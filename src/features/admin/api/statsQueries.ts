// Query hooks behind the Overview's charts: which source feeds them, the events of the chosen period, the libraries, the people, and which library each played item is in.
import type { UserDto, VirtualFolderInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryStructureApi } from '@jellyfin/sdk/lib/utils/api/library-structure-api'
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useApi, useSession } from '../../../api/session'
import { addDays, normaliseId, periodStart, type LibraryRef, type PlayEvent, type SignInEvent, type StatsSource } from '../overview/statsModel'
import { adminKey } from './keys'
import {
  activityToEvents,
  mapItemsToLibraries,
  playbackReportingActive,
  readActivitySince,
  readPluginPlays,
  readRetentionDays,
  readWindowStart,
} from './playStats'
import { usePlugins } from './queries'

/** Chart data is heavy to read on a busy server: read again every five minutes, and on new activity (useOverviewStats). */
const STATS_STALE_MS = 5 * 60_000

/** 'plugin' when Playback Reporting is active, 'core' otherwise; undefined while the plugin list loads (or failed: then core). */
export function useStatsSource(): StatsSource | undefined {
  const plugins = usePlugins()
  const active = playbackReportingActive(plugins.data)
  if (plugins.isError) return 'core'
  if (active === undefined) return undefined
  return active ? 'plugin' : 'core'
}

export interface StatsEvents {
  source: StatsSource
  plays: PlayEvent[]
  signIns: SignInEvent[]
  /** The oldest moment read (UTC ms). */
  coveredFromMs: number
  /** The activity log was longer than the page reads; the oldest days may be incomplete. */
  partial: boolean
  /** The plugin could not be read; plays came from the activity log instead. */
  pluginFailed: boolean
}

/** Plays and sign-ins of the last `days` local days and, where the source keeps them, the `days` before (for the trend). */
/** The period's events; `endDay` is the last day of a custom range (null: the period ends today). */
/** How many days the server keeps its activity log (null: it did not say). */
export function useLogRetention(): UseQueryResult<number | null> {
  const api = useApi()
  return useQuery({ queryKey: adminKey('stats', 'retention'), queryFn: () => readRetentionDays(api, false), staleTime: STATS_STALE_MS })
}

export function useStatsEvents(days: number, endDay: number | null = null): UseQueryResult<StatsEvents> {
  const api = useApi()
  const source = useStatsSource()
  return useQuery({
    queryKey: adminKey('stats', 'events', source ?? 'pending', days, endDay ?? 'today'),
    enabled: source !== undefined,
    retry: false,
    staleTime: STATS_STALE_MS,
    refetchInterval: STATS_STALE_MS,
    refetchIntervalInBackground: false,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<StatsEvents> => {
      const now = Date.now()
      const start = periodStart(endDay ?? now, days)
      const plugin = source === 'plugin'
      const [logRetention, pluginRetention] = await Promise.all([
        readRetentionDays(api, false),
        plugin ? readRetentionDays(api, true) : Promise.resolve(null),
      ])
      const prev = addDays(start, -days)
      const logFrom = readWindowStart(start, prev, logRetention, now)
      const log = await readActivitySince(api, logFrom)
      const fromLog = activityToEvents(log.entries)
      if (plugin) {
        const from = readWindowStart(start, prev, pluginRetention, now)
        try {
          const plays = await readPluginPlays(api, from)
          return { source: 'plugin', plays, signIns: fromLog.signIns, coveredFromMs: from, partial: log.partial, pluginFailed: false }
        } catch {
          // the plugin answers badly (an old version, a locked database): the core figures still stand
          return { source: 'core', plays: fromLog.plays, signIns: fromLog.signIns, coveredFromMs: logFrom, partial: log.partial, pluginFailed: true }
        }
      }
      return { source: 'core', plays: fromLog.plays, signIns: fromLog.signIns, coveredFromMs: logFrom, partial: log.partial, pluginFailed: false }
    },
  })
}

/** Media libraries (not collections), by name. */
export function useStatsLibraries(): UseQueryResult<LibraryRef[]> {
  const api = useApi()
  return useQuery({
    queryKey: adminKey('stats', 'libraries'),
    staleTime: STATS_STALE_MS,
    queryFn: async () => {
      const folders: VirtualFolderInfo[] = (await getLibraryStructureApi(api).getVirtualFolders()).data
      return folders
        .filter((f) => f.ItemId && !['boxsets', 'playlists'].includes(String(f.CollectionType ?? '')))
        .map((f) => ({ id: normaliseId(f.ItemId) ?? '', name: f.Name ?? '' }))
        .sort((a, b) => a.name.localeCompare(b.name))
    },
  })
}

/** People of the server, by name. */
export function useStatsUsers(): UseQueryResult<LibraryRef[]> {
  const api = useApi()
  return useQuery({
    queryKey: adminKey('stats', 'users'),
    staleTime: STATS_STALE_MS,
    queryFn: async () => {
      const users: UserDto[] = (await getUserApi(api).getUsers()).data
      return users
        .filter((u) => u.Id)
        .map((u) => ({ id: normaliseId(u.Id) ?? '', name: u.Name ?? '' }))
        .sort((a, b) => a.name.localeCompare(b.name))
    },
  })
}

/** Answers kept across periods and filters, per server, so each played item is looked up once a page visit. */
const libraryCache = new Map<string, Map<string, string | null>>()

/** The library of every played item, looked up only when a chart needs it (plays by library, a library filter). */
export function useItemLibraries(plays: readonly PlayEvent[] | undefined, libraries: readonly LibraryRef[] | undefined, enabled: boolean) {
  const api = useApi()
  const userId = useSession()?.user.id ?? ''
  const ids = useMemo(() => {
    const set = new Set<string>()
    for (const p of plays ?? []) if (p.itemId) set.add(p.itemId)
    return [...set].sort()
  }, [plays])
  const libIds = useMemo(() => (libraries ?? []).map((l) => l.id), [libraries])
  const query = useQuery({
    queryKey: adminKey('stats', 'item-libraries', libIds.join(','), ids.length, ids[0] ?? '', ids[ids.length - 1] ?? ''),
    enabled: enabled && plays !== undefined && libraries !== undefined && userId !== '',
    staleTime: STATS_STALE_MS,
    retry: false,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let known = libraryCache.get(api.basePath)
      if (!known) {
        known = new Map()
        libraryCache.set(api.basePath, known)
      }
      await mapItemsToLibraries(api, userId, libIds, ids, known)
      return new Map(ids.map((id) => [id, known.get(id) ?? null]))
    },
  })
  const map = query.data
  const libraryOf = useMemo(() => (id: string) => (map ? (map.has(id) ? (map.get(id) ?? null) : undefined) : undefined), [map])
  return { libraryOf, isError: query.isError, isFetching: query.isFetching }
}
