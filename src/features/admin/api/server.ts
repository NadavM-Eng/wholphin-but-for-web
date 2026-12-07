// Reads and writes of the Server subject: the server configuration and branding (whole-object writes through configQueue), languages, API keys, the splash screen, and the server's folders for the folder picker.
import type { AuthenticationInfo, BrandingOptionsDto, LocalizationOption, ServerConfiguration } from '@jellyfin/sdk/lib/generated-client/models'
import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api'
import { getEnvironmentApi } from '@jellyfin/sdk/lib/utils/api/environment-api'
import { getImageApi } from '@jellyfin/sdk/lib/utils/api/image-api'
import { getLocalizationApi } from '@jellyfin/sdk/lib/utils/api/localization-api'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useApi } from '../../../api/session'
import type { FolderEntry } from '../ui/folderPath'
import { updateConfig, type PathChange } from './configQueue'
import { adminKey, adminKeys } from './keys'
import { uploadSplashscreen } from './raw'
import { namedConfigResource, serverConfigResource } from './resources'
import { useAdminMutation } from './useAdminMutation'

export const serverKeys = {
  config: () => adminKey('server', 'config'),
  branding: () => adminKey('server', 'branding'),
  languages: () => adminKey('server', 'languages'),
  apiKeys: () => adminKey('server', 'apiKeys'),
}

export function useServerConfig(): UseQueryResult<ServerConfiguration> {
  const api = useApi()
  return useQuery({ queryKey: serverKeys.config(), staleTime: 0, retry: false, queryFn: async () => (await getSystemApi(api).getConfiguration()).data })
}

export function useBranding(): UseQueryResult<BrandingOptionsDto> {
  const api = useApi()
  return useQuery({
    queryKey: serverKeys.branding(),
    staleTime: 0,
    retry: false,
    queryFn: async () => (await getSystemApi(api).getNamedConfiguration({ key: 'branding' })).data as unknown as BrandingOptionsDto,
  })
}

export function useLanguages(): UseQueryResult<LocalizationOption[]> {
  const api = useApi()
  return useQuery({ queryKey: serverKeys.languages(), staleTime: 10 * 60_000, queryFn: async () => (await getLocalizationApi(api).getLocalizationOptions()).data })
}

/** The server's API keys (newest first). */
export function useApiKeys(): UseQueryResult<AuthenticationInfo[]> {
  const api = useApi()
  return useQuery({
    queryKey: serverKeys.apiKeys(),
    staleTime: 30_000,
    queryFn: async () => [...((await getAuthenticationApi(api).getKeys()).data.Items ?? [])].sort((a, b) => String(b.DateCreated ?? '').localeCompare(String(a.DateCreated ?? ''))),
  })
}

/** Saves the Server page's draft: the configuration paths and the branding paths, each through its own queue. */
export async function saveServer(api: ReturnType<typeof useApi>, config: readonly PathChange[], branding: readonly PathChange[]): Promise<void> {
  if (config.length > 0) await updateConfig<ServerConfiguration>(serverConfigResource(api), config)
  if (branding.length > 0) await updateConfig<BrandingOptionsDto>(namedConfigResource<BrandingOptionsDto>(api, 'branding'), branding)
}

/** Creates a key and returns it (the newest key with that app name: the server's create call answers nothing). */
export function useCreateApiKey() {
  const api = useApi()
  return useAdminMutation<string, string | null>({
    mutationFn: async (app) => {
      const auth = getAuthenticationApi(api)
      await auth.createKey({ app })
      const items = (await auth.getKeys()).data.Items ?? []
      const mine = items.filter((k) => k.AppName === app).sort((a, b) => (b.DateCreated ?? '').localeCompare(a.DateCreated ?? ''))
      return mine[0]?.AccessToken ?? null
    },
    invalidate: [serverKeys.apiKeys()],
  })
}

export function useRevokeApiKey() {
  const api = useApi()
  return useAdminMutation<string>({
    mutationFn: async (key) => {
      await getAuthenticationApi(api).revokeKey({ key })
    },
    invalidate: [serverKeys.apiKeys()],
  })
}

/** Replace the splash screen (and switch it on), or remove the custom one. */
export function useSplash() {
  const api = useApi()
  const upload = useAdminMutation<Blob>({
    mutationFn: async (image) => {
      await uploadSplashscreen(api, image)
      await updateConfig<BrandingOptionsDto>(namedConfigResource<BrandingOptionsDto>(api, 'branding'), [{ path: ['SplashscreenEnabled'], value: true }])
    },
    invalidate: [serverKeys.branding()],
  })
  const remove = useAdminMutation({
    mutationFn: async () => {
      await getImageApi(api).deleteCustomSplashscreen()
    },
    invalidate: [serverKeys.branding()],
  })
  return { upload, remove }
}

/** The folder picker's two reads: subfolders of a path, and the drives. */
export function useFolderFetchers(): { fetchDirectory: (path: string) => Promise<FolderEntry[]>; fetchDrives: () => Promise<FolderEntry[]> } {
  const api = useApi()
  const fetchDirectory = useCallback(async (path: string) => (await getEnvironmentApi(api).getDirectoryContents({ path, includeDirectories: true, includeFiles: false })).data, [api])
  const fetchDrives = useCallback(async () => (await getEnvironmentApi(api).getDrives()).data, [api])
  return { fetchDirectory, fetchDrives }
}

/** The system info key, re-read after a save (a path change may ask for a restart). */
export const systemInfoKey = adminKeys.systemInfo
