// Reads behind Devices and activity: every event of a period (activity log, plays from Playback Reporting when it is installed), the details of the items on screen, the device list, and renaming and removing devices.
import type { Api } from '@jellyfin/sdk'
import type { BaseItemDto, DeviceInfoDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getDeviceApi } from '@jellyfin/sdk/lib/utils/api/device-api'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useApi, useSession } from '../../../api/session'
import { logToEvents, type ActivityEvent } from '../devices/activityModel'
import { normaliseId, periodStart } from '../overview/statsModel'
import { adminKey } from './keys'
import { fromServerLocal, methodOf, readActivitySince, readServerOffset, select, toServerLocal } from './playStats'
import { useStatsSource } from './statsQueries'

const LOCAL_STAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/

/** Every play from `sinceLocal` on (server local time), newest first, with the device and app it ran on. */
export function activityPlaysQuery(sinceLocal: string): string {
  if (!LOCAL_STAMP.test(sinceLocal)) throw new Error('activityPlaysQuery: bad timestamp')
  return `SELECT DateCreated, UserId, ItemId, ItemType, ItemName, PlaybackMethod, ClientName, DeviceName, PlayDuration FROM PlaybackActivity WHERE DateCreated >= '${sinceLocal}' ORDER BY DateCreated DESC`
}

/** Rows of `activityPlaysQuery` → play events. */
export function pluginRowsToEvents(rows: readonly (readonly (string | null)[])[], offsetSeconds: number): ActivityEvent[] {
  const out: ActivityEvent[] = []
  rows.forEach((r, i) => {
    const at = fromServerLocal(r[0] ?? '', offsetSeconds)
    if (!Number.isFinite(at)) return
    const seconds = Number(r[8])
    out.push({
      key: `pr-${i}-${r[0]}`,
      at,
      kind: 'play',
      userId: normaliseId(r[1]),
      itemId: normaliseId(r[2]),
      text: r[4] || null,
      note: null,
      severity: null,
      client: r[6] || null,
      device: r[7] || null,
      method: methodOf(r[5]),
      seconds: Number.isFinite(seconds) ? seconds : null,
    })
  })
  return out
}

export interface ActivityLoad {
  source: 'plugin' | 'core'
  events: ActivityEvent[]
  /** The log was longer than one load reads: the oldest days of the period may miss events. */
  partial: boolean
  /** The plugin did not answer: plays come from the log (no device, no time watched). */
  pluginFailed: boolean
  fromMs: number
}

/** Every event of the last `days` local days. Not under the 'activity' key area: the socket refreshes that one on every event. */
export function useActivityEvents(days: number): UseQueryResult<ActivityLoad> {
  const api = useApi()
  const source = useStatsSource()
  return useQuery({
    queryKey: adminKey('log', 'events', source ?? 'pending', days),
    enabled: source !== undefined,
    retry: false,
    staleTime: 60_000,
    refetchInterval: 2 * 60_000,
    refetchIntervalInBackground: false,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ActivityLoad> => {
      const fromMs = periodStart(Date.now(), days)
      const log = await readActivitySince(api, fromMs)
      if (source === 'plugin') {
        try {
          const offset = await readServerOffset(api)
          const rows = (await select(api, activityPlaysQuery(toServerLocal(fromMs, offset)))).results ?? []
          return { source: 'plugin', events: [...logToEvents(log.entries, true), ...pluginRowsToEvents(rows, offset)], partial: log.partial, pluginFailed: false, fromMs }
        } catch {
          // an old plugin or a locked database: the log's plays still stand
        }
        return { source: 'core', events: logToEvents(log.entries, false), partial: log.partial, pluginFailed: true, fromMs }
      }
      return { source: 'core', events: logToEvents(log.entries, false), partial: log.partial, pluginFailed: false, fromMs }
    },
  })
}

export interface ItemDetails {
  name: string | null
  type: string | null
  seriesName: string | null
  seriesId: string | null
  season: number | null
  episode: number | null
  runtimeTicks: number | null
}

async function readItems(api: Api, userId: string, ids: readonly string[]): Promise<Map<string, ItemDetails>> {
  const out = new Map<string, ItemDetails>()
  for (let i = 0; i < ids.length; i += 80) {
    const res = await getLibraryApi(api).getItems({ userId, ids: ids.slice(i, i + 80), enableImages: false, enableUserData: false, enableTotalRecordCount: false })
    for (const it of res.data.Items ?? []) {
      const id = normaliseId(it.Id)
      if (id) out.set(id, toDetails(it))
    }
  }
  return out
}

export function toDetails(it: BaseItemDto): ItemDetails {
  return {
    name: it.Name ?? null,
    type: it.Type ?? null,
    seriesName: it.SeriesName ?? null,
    seriesId: normaliseId(it.SeriesId),
    season: it.ParentIndexNumber ?? null,
    episode: it.IndexNumber ?? null,
    runtimeTicks: it.RunTimeTicks ?? null,
  }
}

/** A short fingerprint of a sorted id list, for a query key (the list itself can be thousands of ids). */
export function idsHash(ids: readonly string[]): string {
  let h = 2166136261
  for (const id of ids) for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

/** Titles and lengths of these items (one request per 80); an item no longer on the server is absent. */
export function useItemDetails(ids: readonly string[]): UseQueryResult<Map<string, ItemDetails>> {
  const api = useApi()
  const me = useSession()?.user.id ?? ''
  const sorted = [...new Set(ids)].sort()
  return useQuery({
    queryKey: adminKey('log', 'items', sorted.length, idsHash(sorted)),
    enabled: sorted.length > 0 && me !== '',
    staleTime: 10 * 60_000,
    retry: false,
    placeholderData: keepPreviousData,
    queryFn: () => readItems(api, me, sorted),
  })
}

export const devicesKey = () => adminKey('devices', 'list')

/** Every device the server knows, most recently used first. */
export function useDeviceList(): UseQueryResult<DeviceInfoDto[]> {
  const api = useApi()
  return useQuery({
    queryKey: devicesKey(),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const items = (await getDeviceApi(api).getDevices()).data.Items ?? []
      return [...items].sort((a, b) => Date.parse(b.DateLastActivity ?? '') - Date.parse(a.DateLastActivity ?? '') || 0)
    },
  })
}

/** The name a device shows: the one an administrator gave it, else its own. */
export const deviceName = (d: Pick<DeviceInfoDto, 'CustomName' | 'Name'>): string => d.CustomName?.trim() || d.Name || ''

export async function renameDevice(api: Api, id: string, name: string): Promise<void> {
  await getDeviceApi(api).updateDeviceOptions({ id, deviceOptionsDto: { DeviceId: id, CustomName: name.trim() || null } })
}

export interface RemoveDevicesResult {
  /** List rows now gone (a device that was already gone counts). */
  removed: number
  /** List rows asked for. */
  total: number
  /** The first failure other than "already gone", for the message. */
  firstError: unknown
}

const statusOf = (err: unknown) => (err as { response?: { status?: number } } | null)?.response?.status

/**
 * Removes the devices of the given list rows. The server's device list has one row per sign-in, keyed by the app's
 * device id, so several rows can share an id, and one DELETE /Devices?id= signs out every row of it; a second request
 * for the same id then answers 404. So: one request per distinct id, 404 counts as removed, and a failure does not
 * stop the others. Counts are in rows, the unit the dialogs show.
 */
export async function removeDevices(
  api: Api,
  ids: readonly string[],
  deleteOne: (id: string) => Promise<unknown> = (id) => getDeviceApi(api).deleteDevice({ id: [id] }),
): Promise<RemoveDevicesResult> {
  const rows = new Map<string, number>()
  for (const id of ids) rows.set(id, (rows.get(id) ?? 0) + 1)
  let removed = 0
  let firstError: unknown = null
  for (const [id, count] of rows) {
    try {
      await deleteOne(id)
      removed += count
    } catch (err) {
      if (statusOf(err) === 404) removed += count
      else firstError ??= err
    }
  }
  return { removed, total: ids.length, firstError }
}
