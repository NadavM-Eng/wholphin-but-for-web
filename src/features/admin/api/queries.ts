// Read hooks for the admin Overview: system info, storage, sessions, scheduled tasks, activity log and installed plugins.
import type {
  ActivityLogEntry,
  ActivityLogEntryQueryResult,
  PluginInfo,
  SessionInfoDto,
  SystemInfo,
  SystemStorageDto,
  TaskInfo,
} from '@jellyfin/sdk/lib/generated-client/models'
import { getPluginApi } from '@jellyfin/sdk/lib/utils/api/plugin-api'
import { getScheduledTaskApi } from '@jellyfin/sdk/lib/utils/api/scheduled-task-api'
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useApi } from '../../../api/session'
import { adminKey, adminKeys } from './keys'
import { ACTIVE_WITHIN_SECONDS, POLL_MS, useLivePoll } from './liveStore'
import { toNowPlayingRows, type NowPlayingRow } from './nowPlaying'

/** `GET /System/Info`: `HasPendingRestart`, `HasUpdateAvailable`, version, paths. Re-read each minute; a `RestartRequired` message refetches it at once. */
export function useSystemInfo(): UseQueryResult<SystemInfo> {
  const api = useApi()
  const refetchInterval = useLivePoll(POLL_MS.systemInfo)
  return useQuery({
    queryKey: adminKeys.systemInfo(),
    retry: false,
    queryFn: async () => (await getSystemApi(api).getSystemInfo()).data,
    staleTime: 0,
    refetchInterval,
  })
}

/** `GET /System/Info/Storage`: folders with free and used bytes, and the libraries' folders. */
export function useStorage(): UseQueryResult<SystemStorageDto> {
  const api = useApi()
  return useQuery({
    queryKey: adminKeys.storage(),
    queryFn: async () => (await getSystemApi(api).getSystemStorage()).data,
    staleTime: 60_000,
    // the server sends no message when disks fill up: read again every five minutes
    refetchInterval: 5 * 60_000,
  })
}

/** Active sessions, live over the socket, polled every 2 s while it is down. */
export function useSessions(): UseQueryResult<SessionInfoDto[]> {
  const api = useApi()
  const refetchInterval = useLivePoll(POLL_MS.sessions)
  return useQuery({
    queryKey: adminKeys.sessions(),
    retry: false,
    queryFn: async () => (await getSessionApi(api).getSessions({ activeWithinSeconds: ACTIVE_WITHIN_SECONDS })).data,
    staleTime: 0,
    refetchInterval,
  })
}

/** Sessions that are playing something, as view-model rows (user, client, title parts, position, play method, transcode). */
export function useNowPlaying(): UseQueryResult<NowPlayingRow[]> {
  const api = useApi()
  const refetchInterval = useLivePoll(POLL_MS.sessions)
  return useQuery({
    queryKey: adminKeys.sessions(),
    retry: false,
    queryFn: async () => (await getSessionApi(api).getSessions({ activeWithinSeconds: ACTIVE_WITHIN_SECONDS })).data,
    staleTime: 0,
    refetchInterval,
    select: toNowPlayingRows,
  })
}

/** All scheduled tasks, hidden ones included (filter with `visibleTasks`); live over the socket, polled every 10 s while it is down. */
export function useScheduledTasks(): UseQueryResult<TaskInfo[]> {
  const api = useApi()
  const refetchInterval = useLivePoll(POLL_MS.tasks)
  return useQuery({
    queryKey: adminKeys.tasks(),
    retry: false,
    queryFn: async () => (await getScheduledTaskApi(api).getTasks()).data,
    staleTime: 0,
    refetchInterval,
  })
}

export const visibleTasks = (tasks: readonly TaskInfo[] | undefined): TaskInfo[] =>
  (tasks ?? []).filter((t) => !t.IsHidden)

export interface ActivityLogParams {
  startIndex: number
  limit: number
  /** `true` is the "People" filter, `false` the "System" filter, absent or null all rows. */
  hasUserId?: boolean | null
}

/**
 * One page of the activity log, newest first (the server's order cannot be changed). An `ActivityLogEntry` message
 * refetches the open pages; while the socket is down page 1 is polled every 30 s.
 */
export function useActivityLog(params: ActivityLogParams): UseQueryResult<ActivityLogEntryQueryResult> {
  const api = useApi()
  const poll = useLivePoll(POLL_MS.activity)
  return useQuery({
    queryKey: adminKeys.activity({ startIndex: params.startIndex, limit: params.limit, hasUserId: params.hasUserId ?? null }),
    queryFn: async () =>
      (
        await getSystemApi(api).getLogEntries({
          startIndex: params.startIndex,
          limit: params.limit,
          ...(params.hasUserId == null ? {} : { hasUserId: params.hasUserId }),
        })
      ).data,
    staleTime: 0,
    retry: false,
    placeholderData: keepPreviousData,
    refetchInterval: params.startIndex === 0 ? poll : false,
  })
}

/** Installed plugins with their status (`Active`, `Restart`, `Malfunctioned`...). */
export function usePlugins(): UseQueryResult<PluginInfo[]> {
  const api = useApi()
  return useQuery({
    queryKey: adminKeys.plugins(),
    queryFn: async () => (await getPluginApi(api).getPlugins()).data,
    staleTime: 30_000,
  })
}

/** How far back the Overview looks for failed sign-ins. */
export const FAILED_SIGNIN_WINDOW_MS = 7 * 86_400_000
const FAILED_PAGE = 200
const FAILED_MAX_ROWS = 1000

/**
 * Failed sign-ins of the last 7 days: the activity log from `minDate` on, system rows only (`hasUserId: false`, a failed
 * sign-in carries the empty user id), read page by page while more exist (at most 1000 rows) and cut on the client to
 * `Type === 'AuthenticationFailed'`. Its key sits under the activity area, so an `ActivityLogEntry` message refetches it.
 */
export function useFailedSignIns(): UseQueryResult<ActivityLogEntry[]> {
  const api = useApi()
  const refetchInterval = useLivePoll(POLL_MS.activity)
  return useQuery({
    queryKey: adminKey('activity', 'failed-signins'),
    retry: false,
    queryFn: async () => {
      const minDate = new Date(Date.now() - FAILED_SIGNIN_WINDOW_MS).toISOString()
      const found: ActivityLogEntry[] = []
      let startIndex = 0
      for (;;) {
        const page = (await getSystemApi(api).getLogEntries({ startIndex, limit: FAILED_PAGE, minDate, hasUserId: false })).data
        const items = page.Items ?? []
        found.push(...items.filter((e) => e.Type === 'AuthenticationFailed'))
        startIndex += items.length
        if (items.length === 0 || startIndex >= (page.TotalRecordCount ?? 0) || startIndex >= FAILED_MAX_ROWS) break
      }
      return found
    },
    staleTime: 0,
    refetchInterval,
  })
}
