// Reads and writes of the Libraries subject: the libraries with their options, item counts, the available fetchers, languages and countries, and the actions (add, rename, folders, options through configQueue, scan, refresh, remove).
import type { Api } from '@jellyfin/sdk'
import type {
  CollectionTypeOptions,
  CountryInfo,
  CultureDto,
  ItemCounts,
  LibraryOptions,
  LibraryOptionsResultDto,
  MetadataRefreshMode,
  VirtualFolderInfo,
} from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getLibraryStructureApi } from '@jellyfin/sdk/lib/utils/api/library-structure-api'
import { getLocalizationApi } from '@jellyfin/sdk/lib/utils/api/localization-api'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useApi, useSession } from '../../../api/session'
import { normaliseId } from '../overview/statsModel'
import type { ConfigResource } from './configQueue'
import { adminKey } from './keys'
import { fileToBase64, rawRequest } from './raw'
import { queueId } from './resources'
import { useAdminMutation } from './useAdminMutation'

export const libraryKeys = {
  all: () => adminKey('libraries'),
  folders: () => adminKey('libraries', 'folders'),
  counts: () => adminKey('libraries', 'counts'),
  perLibrary: () => adminKey('libraries', 'per-library'),
  available: (type: string) => adminKey('libraries', 'available', type),
  cultures: () => adminKey('libraries', 'cultures'),
  countries: () => adminKey('libraries', 'countries'),
}

/** On 10.11 a folder also has a network share path; Jellyfin 12 dropped it (the SDK type no longer names it). */
export type PathInfo = { Path?: string; NetworkPath?: string | null }

/** Every library (virtual folder) with its folders and options, by name. */
export function useVirtualFolders(): UseQueryResult<VirtualFolderInfo[]> {
  const api = useApi()
  return useQuery({
    queryKey: libraryKeys.folders(),
    staleTime: 5_000,
    retry: false,
    queryFn: async () => [...(await getLibraryStructureApi(api).getVirtualFolders()).data].sort((a, b) => (a.Name ?? '').localeCompare(b.Name ?? '')),
  })
}

/** The whole server's counts (movies, shows, episodes, songs, albums...). */
export function useItemCounts(): UseQueryResult<ItemCounts> {
  const api = useApi()
  return useQuery({ queryKey: libraryKeys.counts(), staleTime: 60_000, queryFn: async () => (await getLibraryApi(api).getItemCounts()).data })
}

export interface LibraryCounts {
  /** Main count and its kind: movies, shows, songs, videos or items. */
  main: number
  mainKind: 'movies' | 'shows' | 'songs' | 'videos' | 'books' | 'items'
  /** Episodes of a shows library. */
  episodes: number | null
}

/** What a library's main count is, by its content type. */
export function countKinds(type: string | null | undefined): { kind: LibraryCounts['mainKind']; types: string[]; episodes: boolean } {
  switch (type) {
    case 'movies':
      return { kind: 'movies', types: ['Movie'], episodes: false }
    case 'tvshows':
      return { kind: 'shows', types: ['Series'], episodes: true }
    case 'music':
      return { kind: 'songs', types: ['Audio'], episodes: false }
    case 'musicvideos':
      return { kind: 'videos', types: ['MusicVideo'], episodes: false }
    case 'books':
      return { kind: 'books', types: ['Book', 'AudioBook'], episodes: false }
    default:
      return { kind: 'items', types: [], episodes: false }
  }
}

/**
 * One or two count requests per library (`limit: 0`, total only): the main kind and, for shows, the episodes; real
 * items only, as `/Items/Counts` counts them. Kept for five minutes; fine for the ten-odd libraries a server has.
 */
export function useLibraryCounts(folders: readonly VirtualFolderInfo[] | undefined): UseQueryResult<Map<string, LibraryCounts>> {
  const api = useApi()
  const userId = useSession()?.user.id ?? ''
  const ids = (folders ?? []).map((f) => `${normaliseId(f.ItemId)}:${f.CollectionType ?? ''}`).join(',')
  return useQuery({
    queryKey: [...libraryKeys.perLibrary(), ids],
    enabled: folders !== undefined && userId !== '',
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const out = new Map<string, LibraryCounts>()
      const count = async (parentId: string, types: string[]) =>
        (
          await getLibraryApi(api).getItems({
            userId,
            parentId,
            recursive: true,
            limit: 0,
            enableTotalRecordCount: true,
            enableImages: false,
            enableUserData: false,
            // only items on disk, the rule of the server's own /Items/Counts (IsVirtualItem = false), so a row and the
            // tiles count alike: missing episodes a metadata plugin adds as placeholders are not counted
            excludeLocationTypes: ['Virtual'],
            ...(types.length ? { includeItemTypes: types as never } : { isFolder: false }),
          })
        ).data.TotalRecordCount ?? 0
      await Promise.all(
        (folders ?? []).map(async (f) => {
          const id = normaliseId(f.ItemId)
          if (!id) return
          const k = countKinds(f.CollectionType)
          const [main, episodes] = await Promise.all([count(id, k.types), k.episodes ? count(id, ['Episode']) : Promise.resolve(null)])
          out.set(id, { main, mainKind: k.kind, episodes })
        }),
      )
      return out
    },
  })
}

/** The fetchers, savers and providers the server offers for a content type. */
export function useAvailableOptions(type: CollectionTypeOptions | string | null | undefined, isNew = false): UseQueryResult<LibraryOptionsResultDto> {
  const api = useApi()
  return useQuery({
    queryKey: libraryKeys.available(`${type ?? 'mixed'}:${isNew}`),
    staleTime: 10 * 60_000,
    queryFn: async () => (await getLibraryApi(api).getLibraryOptionsInfo({ libraryContentType: (type ?? undefined) as never, isNewLibrary: isNew })).data,
  })
}

export function useCultures(): UseQueryResult<CultureDto[]> {
  const api = useApi()
  return useQuery({ queryKey: libraryKeys.cultures(), staleTime: 60 * 60_000, queryFn: async () => (await getLocalizationApi(api).getCultures()).data })
}

export function useCountries(): UseQueryResult<CountryInfo[]> {
  const api = useApi()
  return useQuery({ queryKey: libraryKeys.countries(), staleTime: 60 * 60_000, queryFn: async () => (await getLocalizationApi(api).getCountries()).data })
}

/**
 * One library's options as a configQueue resource: read fresh right before a save (with its folders, as the server
 * stores them together) and written whole.
 */
export function libraryOptionsResource(api: Api, itemId: string): ConfigResource<LibraryOptions> {
  return {
    id: queueId(api, `library:${itemId}`),
    read: async () => {
      const folder = (await getLibraryStructureApi(api).getVirtualFolders()).data.find((f) => normaliseId(f.ItemId) === normaliseId(itemId))
      if (!folder?.LibraryOptions) throw new Error('The library is gone or came back without options')
      return folder.LibraryOptions
    },
    write: async (LibraryOptions) => {
      await getLibraryStructureApi(api).updateLibraryOptions({ updateLibraryOptionsDto: { Id: itemId, LibraryOptions } })
    },
  }
}

export function useRenameLibrary() {
  const api = useApi()
  return useAdminMutation<{ name: string; newName: string }>({
    mutationFn: async ({ name, newName }) => {
      // with a refresh, as the stock dashboard does: a renamed library has no item (and no id) until the server scans
      await getLibraryStructureApi(api).renameVirtualFolder({ name, newName, refreshLibrary: true })
    },
    invalidate: [libraryKeys.all()],
  })
}

export function useAddFolder() {
  const api = useApi()
  return useAdminMutation<{ library: string; path: string; networkPath?: string }>({
    mutationFn: async ({ library, path, networkPath }) => {
      const PathInfo: PathInfo = { Path: path, ...(networkPath ? { NetworkPath: networkPath } : {}) }
      await getLibraryStructureApi(api).addMediaPath({ mediaPathDto: { Name: library, PathInfo }, refreshLibrary: false })
    },
    invalidate: [libraryKeys.all()],
  })
}

export function useRemoveFolder() {
  const api = useApi()
  return useAdminMutation<{ library: string; path: string }>({
    mutationFn: async ({ library, path }) => {
      await getLibraryStructureApi(api).removeMediaPath({ name: library, path, refreshLibrary: false })
    },
    invalidate: [libraryKeys.all()],
  })
}

/** A folder's network share path (10.11 only). */
export async function updateNetworkPath(api: Api, library: string, path: string, networkPath: string): Promise<void> {
  const PathInfo: PathInfo = { Path: path, NetworkPath: networkPath || null }
  await getLibraryStructureApi(api).updateMediaPath({ updateMediaPathRequestDto: { Name: library, PathInfo } })
}

export function useAddLibrary() {
  const api = useApi()
  return useAdminMutation<{ name: string; type: CollectionTypeOptions; paths: PathInfo[]; options: LibraryOptions }>({
    mutationFn: async ({ name, type, paths, options }) => {
      await getLibraryStructureApi(api).addVirtualFolder({
        name,
        collectionType: type,
        // a library with folders is scanned at once, as in the stock dashboard; an empty one has nothing to scan
        refreshLibrary: paths.length > 0,
        addVirtualFolderDto: { LibraryOptions: { ...options, PathInfos: paths } },
      })
    },
    invalidate: [libraryKeys.all()],
    silent: true,
  })
}

export function useRemoveLibrary() {
  const api = useApi()
  return useAdminMutation<string>({
    mutationFn: async (name) => {
      await getLibraryStructureApi(api).removeVirtualFolder({ name, refreshLibrary: false })
    },
    invalidate: [libraryKeys.all()],
  })
}

export type RefreshKind = 'scan' | 'missing' | 'replaceMetadata'

/**
 * Scan one library for new and changed files, or refresh its metadata (search for missing, or replace all), as
 * jellyfin-web's refresh dialog does; existing images and trickplay images are replaced only when asked.
 */
export function useRefreshLibrary() {
  const api = useApi()
  return useAdminMutation<{ itemId: string; kind: RefreshKind; replaceImages?: boolean; replaceTrickplay?: boolean }>({
    mutationFn: async ({ itemId, kind, replaceImages = false, replaceTrickplay = false }) => {
      const mode: MetadataRefreshMode = kind === 'scan' ? 'Default' : 'FullRefresh'
      await getLibraryApi(api).refreshItem({
        itemId,
        metadataRefreshMode: mode,
        imageRefreshMode: mode,
        replaceAllMetadata: kind === 'replaceMetadata',
        replaceAllImages: kind !== 'scan' && replaceImages,
        regenerateTrickplay: kind !== 'scan' && replaceTrickplay,
      })
    },
    invalidate: [adminKey('tasks')],
  })
}

/** The kinds of picture a library itself can have (shown for it on the home screen). */
export const LIBRARY_IMAGE_TYPES = ['Primary', 'Backdrop', 'Thumb', 'Logo'] as const
export type LibraryImageType = (typeof LIBRARY_IMAGE_TYPES)[number]

/** A library's own pictures: which kinds it has, with each one's tag (for the address). */
export function useLibraryImages(itemId: string | null): UseQueryResult<Partial<Record<LibraryImageType, string>>> {
  const api = useApi()
  return useQuery({
    queryKey: adminKey('libraries', 'images', itemId ?? ''),
    enabled: !!itemId,
    queryFn: async () => {
      const list = (await rawRequest<{ ImageType?: string; ImageTag?: string | null }[]>(api, { method: 'GET', url: `/Items/${itemId}/Images` })).data
      const out: Partial<Record<LibraryImageType, string>> = {}
      for (const i of list) if (i.ImageType && (LIBRARY_IMAGE_TYPES as readonly string[]).includes(i.ImageType)) out[i.ImageType as LibraryImageType] = i.ImageTag ?? ''
      return out
    },
  })
}

/** Sets or removes one of a library's pictures (`file` null removes it). */
export function useSetLibraryImage(itemId: string | null) {
  const api = useApi()
  return useAdminMutation<{ type: LibraryImageType; file: Blob | null }>({
    mutationFn: async ({ type, file }) => {
      if (!itemId) return
      if (file) await rawRequest(api, { method: 'POST', url: `/Items/${itemId}/Images/${type}`, data: await fileToBase64(file), contentType: file.type || 'image/png' })
      else await rawRequest(api, { method: 'DELETE', url: `/Items/${itemId}/Images/${type}` })
    },
    invalidate: [adminKey('libraries', 'images', itemId ?? '')],
  })
}
