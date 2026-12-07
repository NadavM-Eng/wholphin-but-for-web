// Reads and writes of the admin Live TV page: the named configuration `livetv` (tuners, guide providers, recording settings), tuner types and discovery, each provider's channel lists, channel mappings, Schedules Direct countries and lineups, and the guide refresh task. Never recordings or timers.
import type { ChannelMappingOptionsDto, FileSystemEntryInfo, ListingsProviderInfo, LiveTvOptions, NameIdPair, NameValuePair, TunerHostInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { getEnvironmentApi } from '@jellyfin/sdk/lib/utils/api/environment-api'
import { getLiveTvApi } from '@jellyfin/sdk/lib/utils/api/live-tv-api'
import { getScheduledTaskApi } from '@jellyfin/sdk/lib/utils/api/scheduled-task-api'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useApi } from '../../../api/session'
import { updateConfig, type PathChange } from './configQueue'
import { adminKey, adminKeys } from './keys'
import { rawRequest } from './raw'
import { namedConfigResource } from './resources'
import { useAdminMutation } from './useAdminMutation'

/** The guide refresh task's key (`RefreshGuideScheduledTask`). */
export const REFRESH_GUIDE_KEY = 'RefreshGuide'

export const liveTvKeys = {
  area: () => adminKey('livetv'),
  config: () => adminKey('livetv', 'config'),
  types: () => adminKey('livetv', 'types'),
  channelCount: () => adminKey('livetv', 'channelCount'),
  mapping: (providerId: string) => adminKey('livetv', 'mapping', providerId),
  discover: () => adminKey('livetv', 'discover'),
  countries: () => adminKey('livetv', 'sdCountries'),
  lineups: (providerId: string, country: string, postcode: string) => adminKey('livetv', 'sdLineups', providerId, country, postcode),
}

export function useLiveTvConfig(): UseQueryResult<LiveTvOptions> {
  const api = useApi()
  return useQuery({
    queryKey: liveTvKeys.config(),
    staleTime: 0,
    retry: false,
    queryFn: async () => (await getSystemApi(api).getNamedConfiguration({ key: 'livetv' })).data as unknown as LiveTvOptions,
  })
}

/** `GET /LiveTv/TunerHosts/Types` (HDHomeRun, M3U, and a plugin's). */
export function useTunerTypes(): UseQueryResult<NameIdPair[]> {
  const api = useApi()
  return useQuery({ queryKey: liveTvKeys.types(), staleTime: 10 * 60_000, queryFn: async () => (await getLiveTvApi(api).getTunerHostTypes()).data })
}

/** How many channels people see in the guide (`/LiveTv/Channels`, count only). */
export function useChannelCount(): UseQueryResult<number> {
  const api = useApi()
  return useQuery({
    queryKey: liveTvKeys.channelCount(),
    staleTime: 60_000,
    retry: false,
    queryFn: async () => (await getLiveTvApi(api).getLiveTvChannels({ limit: 0, enableImages: false, addCurrentProgram: false, enableUserData: false })).data.TotalRecordCount ?? 0,
  })
}

async function readMapping(api: ReturnType<typeof useApi>, providerId: string): Promise<ChannelMappingOptionsDto> {
  return (await getLiveTvApi(api).getChannelMappingOptions({ providerId })).data
}

/**
 * Every provider's channel lists (`/LiveTv/ChannelMappingOptions`). The server reads each tuner it covers for this,
 * so a tuner that does not answer shows here; one slow tuner does not hold the page (the rows wait, not the panels).
 */
export function useProviderReadings(providerIds: readonly string[]) {
  const api = useApi()
  return useQueries({
    queries: providerIds.map((providerId) => ({
      queryKey: liveTvKeys.mapping(providerId),
      staleTime: 60_000,
      retry: false,
      queryFn: () => readMapping(api, providerId),
    })),
  })
}

export function useMappingOptions(providerId: string | null): UseQueryResult<ChannelMappingOptionsDto> {
  const api = useApi()
  return useQuery({
    queryKey: liveTvKeys.mapping(providerId ?? ''),
    enabled: providerId != null,
    staleTime: 60_000,
    retry: false,
    queryFn: () => readMapping(api, providerId ?? ''),
  })
}

/** `GET /LiveTv/Tuners/Discover?newDevicesOnly=true`: HDHomeRuns on the server's network not added yet (takes about 3 s). */
export function useDiscoverTuners(enabled: boolean): UseQueryResult<TunerHostInfo[]> {
  const api = useApi()
  return useQuery({
    queryKey: liveTvKeys.discover(),
    enabled,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: async () => (await getLiveTvApi(api).discoverTuners({ newDevicesOnly: true })).data,
  })
}

/** `POST /LiveTv/TunerHosts` (with `Id` it replaces that tuner). The server reads the tuner first and refuses one it cannot read. */
export function useSaveTuner() {
  const api = useApi()
  return useAdminMutation<TunerHostInfo, TunerHostInfo>({
    silent: true,
    mutationFn: async (tunerHostInfo) => (await getLiveTvApi(api).addTunerHost({ tunerHostInfo })).data,
    invalidate: [liveTvKeys.area()],
  })
}

/** `DELETE /LiveTv/TunerHosts?id=`. */
export function useRemoveTuner() {
  const api = useApi()
  return useAdminMutation<string>({
    mutationFn: async (id) => {
      await getLiveTvApi(api).deleteTunerHost({ id })
    },
    invalidate: [liveTvKeys.area()],
  })
}

export interface SaveProviderVars {
  info: ListingsProviderInfo
  validateLogin?: boolean
  validateListings?: boolean
}

/** `POST /LiveTv/ListingProviders?validateLogin=&validateListings=`: adds or (with `Id`) replaces a provider; answers it with its id. */
export function useSaveProvider() {
  const api = useApi()
  return useAdminMutation<SaveProviderVars, ListingsProviderInfo>({
    silent: true,
    mutationFn: async ({ info, validateLogin, validateListings }) =>
      (await getLiveTvApi(api).addListingProvider({ listingsProviderInfo: info, validateLogin, validateListings })).data,
    invalidate: [liveTvKeys.area()],
  })
}

/** `DELETE /LiveTv/ListingProviders?id=`. */
export function useRemoveProvider() {
  const api = useApi()
  return useAdminMutation<string>({
    mutationFn: async (id) => {
      await getLiveTvApi(api).deleteListingProvider({ id })
    },
    invalidate: [liveTvKeys.area()],
  })
}

/** The server's defaults for a new guide provider (`/LiveTv/ListingProviders/Default`: its XMLTV categories). */
export function useDefaultProvider(enabled: boolean): UseQueryResult<ListingsProviderInfo> {
  const api = useApi()
  return useQuery({ queryKey: adminKey('livetv', 'defaultProvider'), enabled, staleTime: 60 * 60_000, retry: false, queryFn: async () => (await getLiveTvApi(api).getDefaultListingProvider()).data })
}

/** Countries Schedules Direct serves (the server passes their list through). */
export function useSdCountries(enabled: boolean): UseQueryResult<unknown> {
  const api = useApi()
  return useQuery({
    queryKey: liveTvKeys.countries(),
    enabled,
    staleTime: 60 * 60_000,
    retry: false,
    queryFn: async () => (await rawRequest(api, { method: 'GET', url: '/LiveTv/ListingProviders/SchedulesDirect/Countries' })).data,
  })
}

/** Lineups for a country and postcode (`/LiveTv/ListingProviders/Lineups`), through the signed-in provider. */
export function useSdLineups(providerId: string | null, country: string, postcode: string): UseQueryResult<NameIdPair[]> {
  const api = useApi()
  return useQuery({
    queryKey: liveTvKeys.lineups(providerId ?? '', country, postcode),
    enabled: providerId != null && country !== '' && postcode.trim().length >= 2,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => (await getLiveTvApi(api).getLineups({ id: providerId ?? '', type: 'SchedulesDirect', country, location: postcode.trim() })).data,
  })
}

/** Saves the recording settings' changed fields against a fresh read of the `livetv` configuration. */
export async function saveLiveTvSettings(api: ReturnType<typeof useApi>, changes: readonly PathChange[]): Promise<void> {
  if (changes.length > 0) await updateConfig<LiveTvOptions>(namedConfigResource<LiveTvOptions>(api, 'livetv'), changes)
}

/** Starts the guide refresh (`POST /ScheduledTasks/Running/{id}` of the RefreshGuide task). */
async function startGuideRefresh(api: ReturnType<typeof useApi>): Promise<void> {
  const tasks = getScheduledTaskApi(api)
  const task = (await tasks.getTasks({ isHidden: false })).data.find((t) => t.Key === REFRESH_GUIDE_KEY)
  if (task?.Id) await tasks.startTask({ taskId: task.Id })
}

export function useRefreshGuide() {
  const api = useApi()
  return useAdminMutation<void>({
    mutationFn: () => startGuideRefresh(api),
    invalidate: [adminKeys.tasks()],
  })
}

/**
 * Writes one provider's whole mapping list in the `livetv` configuration (one write instead of the per-channel
 * `POST /LiveTv/ChannelMappings`, which rereads every tuner on each call), then refreshes the guide as that call does.
 */
export function useSaveMappings() {
  const api = useApi()
  return useAdminMutation<{ providerId: string; mappings: NameValuePair[] }>({
    silent: true,
    mutationFn: async ({ providerId, mappings }) => {
      const fresh = (await getSystemApi(api).getNamedConfiguration({ key: 'livetv' })).data as unknown as LiveTvOptions
      const index = (fresh.ListingProviders ?? []).findIndex((p) => p.Id === providerId)
      if (index < 0) throw new Error('The guide provider is gone.')
      await updateConfig<LiveTvOptions>(namedConfigResource<LiveTvOptions>(api, 'livetv'), [{ path: ['ListingProviders', index, 'ChannelMappings'], value: mappings }])
      await startGuideRefresh(api)
    },
    invalidate: [liveTvKeys.area(), adminKeys.tasks()],
  })
}

/** The server's folders and files, for the file picker (playlists, guide files, the program run after a recording). */
export function useFileFetchers(): { fetchEntries: (path: string) => Promise<FileSystemEntryInfo[]>; fetchDrives: () => Promise<FileSystemEntryInfo[]> } {
  const api = useApi()
  const fetchEntries = useCallback(async (path: string) => (await getEnvironmentApi(api).getDirectoryContents({ path, includeDirectories: true, includeFiles: true })).data, [api])
  const fetchDrives = useCallback(async () => (await getEnvironmentApi(api).getDrives()).data, [api])
  return { fetchEntries, fetchDrives }
}
