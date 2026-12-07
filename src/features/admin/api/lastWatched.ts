// What each person watched last, and one person's recent plays: from Playback Reporting's table through fixed read-only SELECTs when the plugin is installed, otherwise from the activity log; titles are looked up on the server so they can link to the item.
import type { Api } from '@jellyfin/sdk'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useApi, useSession } from '../../../api/session'
import { normaliseId } from '../overview/statsModel'
import { adminKey } from './keys'
import { fromServerLocal, LOG_PAGE, PLAY_TYPES, readServerOffset, select } from './playStats'
import { useStatsSource } from './statsQueries'

export interface Watched {
  itemId: string | null
  /** The title to show: "Series · Episode" for an episode; null when neither the server nor the source knows it. */
  title: string | null
  /** The item is still on the server (the title can link to it). */
  exists: boolean
  /** UTC ms. */
  at: number
}

/** How many plays "Recently watched" lists. */
export const RECENT_COUNT = 8

/** The newest play of every person (SQLite keeps the other columns of the MAX row). */
export const LAST_PER_USER_QUERY = 'SELECT UserId, ItemId, ItemName, MAX(DateCreated) FROM PlaybackActivity GROUP BY UserId'

const PLUGIN_USER_ID = /^[0-9a-f]{32}$/

/** One person's newest plays; the id is checked to be 32 hex digits (as the plugin stores it) before it goes in. */
export function recentQuery(userId: string): string {
  const id = normaliseId(userId) ?? ''
  if (!PLUGIN_USER_ID.test(id)) throw new Error('recentQuery: bad user id')
  return `SELECT DateCreated, ItemId, ItemName FROM PlaybackActivity WHERE UserId = '${id}' ORDER BY DateCreated DESC LIMIT ${RECENT_COUNT}`
}

interface RawPlay {
  userId: string | null
  itemId: string | null
  /** The plugin's own text ("Series - s01e02 - Title"); null from the activity log. */
  name: string | null
  at: number
}

/** "Show · Episode" for an episode, the item's name otherwise. */
export function titleOf(item: Pick<BaseItemDto, 'Name' | 'SeriesName' | 'Type'>): string | null {
  if (item.Type === 'Episode' && item.SeriesName) return item.Name ? `${item.SeriesName} · ${item.Name}` : item.SeriesName
  return item.Name ?? null
}

/** Newest play per person among `plays` (any order). */
export function newestPerUser(plays: readonly RawPlay[]): Map<string, RawPlay> {
  const out = new Map<string, RawPlay>()
  for (const p of plays) {
    if (!p.userId) continue
    const had = out.get(p.userId)
    if (!had || p.at > had.at) out.set(p.userId, p)
  }
  return out
}

/** Looks the items up once (one request per 80 ids) and names each play. */
async function name(api: Api, userId: string, plays: readonly RawPlay[]): Promise<Watched[]> {
  const ids = [...new Set(plays.map((p) => p.itemId).filter((x): x is string => !!x))]
  const found = new Map<string, BaseItemDto>()
  for (let i = 0; i < ids.length; i += 80) {
    const res = await getLibraryApi(api).getItems({ userId, ids: ids.slice(i, i + 80), enableImages: false, enableUserData: false, enableTotalRecordCount: false })
    for (const item of res.data.Items ?? []) {
      const id = normaliseId(item.Id)
      if (id) found.set(id, item)
    }
  }
  return plays.map((p) => {
    const item = p.itemId ? found.get(p.itemId) : undefined
    return { itemId: p.itemId, title: item ? titleOf(item) : p.name, exists: !!item, at: p.at }
  })
}

/** The newest activity log rows (no filter by person exists in 10.11), at most `pages` pages. */
async function logPlays(api: Api, pages: number, enough: (plays: readonly RawPlay[]) => boolean): Promise<RawPlay[]> {
  const plays: RawPlay[] = []
  for (let page = 0; page < pages; page++) {
    const res = (await getSystemApi(api).getLogEntries({ startIndex: page * LOG_PAGE, limit: LOG_PAGE })).data
    const items = res.Items ?? []
    for (const e of items) {
      if (!e.Type || !PLAY_TYPES.has(e.Type)) continue
      const at = e.Date ? Date.parse(e.Date) : Number.NaN
      if (Number.isFinite(at)) plays.push({ userId: normaliseId(e.UserId), itemId: normaliseId(e.ItemId), name: null, at })
    }
    if (items.length < LOG_PAGE || enough(plays)) break
  }
  return plays
}

/** Activity log pages read for "last watched" (the newest 3,000 rows). */
const LOG_PAGES = 3

/** Each person's newest play, by user id (no dashes, lower case). */
export function useLastWatched(): UseQueryResult<Map<string, Watched>> {
  const api = useApi()
  const me = useSession()?.user.id ?? ''
  const source = useStatsSource()
  return useQuery({
    queryKey: adminKey('watched', 'last', source ?? 'pending'),
    enabled: source !== undefined && me !== '',
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchIntervalInBackground: false,
    retry: false,
    queryFn: async () => {
      let raw: RawPlay[]
      if (source === 'plugin') {
        const offset = await readServerOffset(api)
        const rows = (await select(api, LAST_PER_USER_QUERY)).results ?? []
        raw = rows.map((r) => ({ userId: normaliseId(r[0]), itemId: normaliseId(r[1]), name: r[2] || null, at: fromServerLocal(r[3] ?? '', offset) })).filter((p) => Number.isFinite(p.at))
      } else {
        raw = [...newestPerUser(await logPlays(api, LOG_PAGES, () => false)).values()]
      }
      const named = await name(api, me, raw)
      return new Map(raw.map((p, i) => [p.userId ?? '', named[i] as Watched]))
    },
  })
}

/** One person's newest plays, newest first. */
export function useRecentlyWatched(userId: string): UseQueryResult<Watched[]> {
  const api = useApi()
  const me = useSession()?.user.id ?? ''
  const source = useStatsSource()
  const id = normaliseId(userId) ?? ''
  return useQuery({
    queryKey: adminKey('watched', 'recent', id, source ?? 'pending'),
    enabled: source !== undefined && me !== '' && id !== '',
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      let raw: RawPlay[]
      if (source === 'plugin') {
        const offset = await readServerOffset(api)
        const rows = (await select(api, recentQuery(id))).results ?? []
        raw = rows.map((r) => ({ userId: id, itemId: normaliseId(r[1]), name: r[2] || null, at: fromServerLocal(r[0] ?? '', offset) })).filter((p) => Number.isFinite(p.at))
      } else {
        const mine = (plays: readonly RawPlay[]) => plays.filter((p) => p.userId === id)
        raw = mine(await logPlays(api, LOG_PAGES, (plays) => mine(plays).length >= RECENT_COUNT)).sort((a, b) => b.at - a.at).slice(0, RECENT_COUNT)
      }
      return name(api, me, raw)
    },
  })
}
