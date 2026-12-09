// Every Jellyfin call of the item editor (read the full title, save, refresh, identify, images, delete) in one place, so the screens only deal with data.
import type { Api } from '@jellyfin/sdk'
import type {
  BaseItemDto,
  ImageInfo,
  ImageType,
  MetadataEditorInfo,
  MetadataRefreshMode,
  RemoteImageResult,
  RemoteSearchResult,
  ImageProviderInfo,
  ExternalIdInfo,
} from '@jellyfin/sdk/lib/generated-client/models'
import { getImageApi } from '@jellyfin/sdk/lib/utils/api/image-api'
import { getItemLookupApi } from '@jellyfin/sdk/lib/utils/api/item-lookup-api'
import { getItemUpdateApi } from '@jellyfin/sdk/lib/utils/api/item-update-api'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getRemoteImageApi } from '@jellyfin/sdk/lib/utils/api/remote-image-api'
import { fileToBase64, rawRequest } from '../admin/api/raw'

/** The title as the editor needs it: the whole DTO (GET /Items/{id} has no fields parameter and returns everything). */
export async function fetchEditItem(api: Api, userId: string, itemId: string, signal?: AbortSignal): Promise<BaseItemDto> {
  return (await getLibraryApi(api).getItem({ itemId, userId }, { signal })).data
}

export async function fetchEditorInfo(api: Api, itemId: string, signal?: AbortSignal): Promise<MetadataEditorInfo> {
  return (await getItemUpdateApi(api).getMetadataEditorInfo({ itemId }, { signal })).data
}

/** `POST /Items/{id}`: the whole edited DTO replaces the stored metadata. */
export async function saveItem(api: Api, itemId: string, item: BaseItemDto): Promise<void> {
  await getItemUpdateApi(api).updateItem({ itemId, baseItemDto: item })
}

export type RefreshKind = 'scan' | 'missing' | 'replaceAll'

/** One title's refresh, with jellyfin-web's three modes; images are replaced only when asked and never by a plain scan. */
export async function refreshItem(api: Api, itemId: string, kind: RefreshKind, replaceImages: boolean): Promise<void> {
  const mode: MetadataRefreshMode = kind === 'scan' ? 'Default' : 'FullRefresh'
  await getLibraryApi(api).refreshItem({
    itemId,
    metadataRefreshMode: mode,
    imageRefreshMode: mode,
    replaceAllMetadata: kind === 'replaceAll',
    replaceAllImages: kind !== 'scan' && replaceImages,
  })
}

// ---- Identify

/** The kinds of title the server can search a provider for (Episodes and seasons are identified through their series). */
export type IdentifyKind = 'Movie' | 'Series' | 'BoxSet' | 'MusicAlbum' | 'MusicArtist' | 'MusicVideo' | 'Person' | 'Trailer'

const IDENTIFY_KINDS: readonly string[] = ['Movie', 'Series', 'BoxSet', 'MusicAlbum', 'MusicArtist', 'MusicVideo', 'Person', 'Trailer']

export function identifyKindOf(type: string | null | undefined): IdentifyKind | null {
  return type && IDENTIFY_KINDS.includes(type) ? (type as IdentifyKind) : null
}

export interface IdentifyQuery {
  name: string
  year?: number
  providerIds: Record<string, string>
}

export async function fetchExternalIds(api: Api, itemId: string, signal?: AbortSignal): Promise<ExternalIdInfo[]> {
  return (await getItemLookupApi(api).getExternalIdInfos({ itemId }, { signal })).data
}

export async function searchRemote(api: Api, itemId: string, kind: IdentifyKind, q: IdentifyQuery): Promise<RemoteSearchResult[]> {
  const lookup = getItemLookupApi(api)
  const SearchInfo = { Name: q.name || undefined, Year: q.year, ProviderIds: q.providerIds }
  const base = { ItemId: itemId }
  switch (kind) {
    case 'Movie':
      return (await lookup.getMovieRemoteSearchResults({ movieInfoRemoteSearchQuery: { ...base, SearchInfo } })).data
    case 'Series':
      return (await lookup.getSeriesRemoteSearchResults({ seriesInfoRemoteSearchQuery: { ...base, SearchInfo } })).data
    case 'BoxSet':
      return (await lookup.getBoxSetRemoteSearchResults({ boxSetInfoRemoteSearchQuery: { ...base, SearchInfo } })).data
    case 'MusicAlbum':
      return (await lookup.getMusicAlbumRemoteSearchResults({ albumInfoRemoteSearchQuery: { ...base, SearchInfo } })).data
    case 'MusicArtist':
      return (await lookup.getMusicArtistRemoteSearchResults({ artistInfoRemoteSearchQuery: { ...base, SearchInfo } })).data
    case 'MusicVideo':
      return (await lookup.getMusicVideoRemoteSearchResults({ musicVideoInfoRemoteSearchQuery: { ...base, SearchInfo } })).data
    case 'Person':
      return (await lookup.getPersonRemoteSearchResults({ personLookupInfoRemoteSearchQuery: { ...base, SearchInfo } })).data
    case 'Trailer':
      return (await lookup.getTrailerRemoteSearchResults({ trailerInfoRemoteSearchQuery: { ...base, SearchInfo } })).data
  }
}

/** Overwrites the title's metadata with the picked result; `replaceAllImages` also swaps its pictures. */
export async function applyIdentify(api: Api, itemId: string, result: RemoteSearchResult, replaceAllImages: boolean): Promise<void> {
  await getItemLookupApi(api).applySearchCriteria({ itemId, remoteSearchResult: result, replaceAllImages })
}

// ---- Images

export async function fetchImageInfos(api: Api, itemId: string, signal?: AbortSignal): Promise<ImageInfo[]> {
  return (await getImageApi(api).getItemImageInfos({ itemId }, { signal })).data
}

export async function deleteImage(api: Api, itemId: string, type: ImageType, index: number | null | undefined): Promise<void> {
  await getImageApi(api).deleteItemImage({ itemId, imageType: type, imageIndex: index ?? undefined })
}

/** Moves one picture (backdrops and screenshots keep an order) to a new place. */
export async function moveImage(api: Api, itemId: string, type: ImageType, index: number, newIndex: number): Promise<void> {
  await getImageApi(api).updateItemImageIndex({ itemId, imageType: type, imageIndex: index, newIndex })
}

/** `POST /Items/{id}/Images/{type}`: the server wants the file as base64 text with the image's content type (the SDK would send raw bytes). */
export async function uploadImage(api: Api, itemId: string, type: ImageType, file: File): Promise<void> {
  await rawRequest(api, {
    method: 'POST',
    url: `/Items/${encodeURIComponent(itemId)}/Images/${type}`,
    data: await fileToBase64(file),
    contentType: file.type || 'image/png',
  })
}

export async function fetchImageProviders(api: Api, itemId: string, signal?: AbortSignal): Promise<ImageProviderInfo[]> {
  return (await getRemoteImageApi(api).getRemoteImageProviders({ itemId }, { signal })).data
}

export const REMOTE_PAGE = 30

export async function fetchRemoteImages(
  api: Api,
  itemId: string,
  type: ImageType,
  opts: { providerName?: string; startIndex: number; allLanguages: boolean },
  signal?: AbortSignal,
): Promise<RemoteImageResult> {
  return (
    await getRemoteImageApi(api).getRemoteImages(
      { itemId, type, providerName: opts.providerName || undefined, startIndex: opts.startIndex, limit: REMOTE_PAGE, includeAllLanguages: opts.allLanguages },
      { signal },
    )
  ).data
}

export async function downloadRemoteImage(api: Api, itemId: string, type: ImageType, imageUrl: string): Promise<void> {
  await getRemoteImageApi(api).downloadRemoteImage({ itemId, type, imageUrl })
}

// ---- Delete

/** `DELETE /Items/{id}`: removes the title from the library AND its files from the disk (a series: every episode). */
export async function deleteItemWithFiles(api: Api, itemId: string): Promise<void> {
  await getLibraryApi(api).deleteItem({ itemId })
}
