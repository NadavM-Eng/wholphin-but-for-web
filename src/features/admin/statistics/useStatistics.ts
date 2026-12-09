// Statistics' data: every Seerr request (through the proxy, with the admin's Seerr session), the requested titles in Jellyfin, each person's watch state on them (UserData), first plays from Playback Reporting where it is installed, and titles not in the library yet from Seerr; cached 10 minutes, Refresh reads again.
import type { Api } from '@jellyfin/sdk'
import type { BaseItemDto, UserDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useState } from 'react'
import { useApi } from '../../../api/session'
import { hasPermission, seerrApi, useSeerrSession, type MediaRequest } from '../../../api/seerr'
import { adminKey } from '../api/keys'
import { fromServerLocal, playbackReportingActive, readServerOffset, select } from '../api/playStats'
import { usePlugins } from '../api/queries'
import { useUsersList } from '../api/users'
import type { ItemInfo, StatsRequest, Viewing } from './statsModel'

/** Statistics are read again after this long (or on Refresh). */
export const STATS_STALE_MS = 10 * 60_000
const PAGE = 100
const ID_CHUNK = 100
/** At most this many Seerr title lookups for requests not in the library yet (the rest say "Unknown title"). */
const TITLE_LOOKUPS = 60

const statsKey = (...parts: string[]) => adminKey('statistics', ...parts)

/**
 * How much of the picture this panel can see: everything ('full'), or only Jellyfin's part because Seerr is missing,
 * not linked, or its account may not see everyone's requests ('jellyfinOnly').
 */
export type StatsMode = 'checking' | 'full' | 'jellyfinOnly'

export function useStatsMode(): StatsMode {
  const seerr = useSeerrSession()
  if (seerr.status === 'checking') return 'checking'
  if (!seerr.active) return 'jellyfinOnly'
  return hasPermission(seerr.user, 'MANAGE_REQUESTS') ? 'full' : 'jellyfinOnly'
}

export function toStatsRequest(r: MediaRequest): StatsRequest {
  const m = r.media
  const first = r.is4k ? m?.jellyfinMediaId4k : m?.jellyfinMediaId
  const other = r.is4k ? m?.jellyfinMediaId : m?.jellyfinMediaId4k
  const added = m?.mediaAddedAt ? Date.parse(m.mediaAddedAt) : Number.NaN
  return {
    id: r.id,
    createdAt: r.createdAt ? Date.parse(r.createdAt) : 0,
    status: r.status,
    kind: r.type === 'tv' ? 'tv' : 'movie',
    is4k: !!r.is4k,
    tmdbId: m?.tmdbId ?? null,
    requester: {
      seerrId: r.requestedBy?.id ?? null,
      jellyfinId: r.requestedBy?.jellyfinUserId ?? null,
      name: r.requestedBy?.displayName || r.requestedBy?.jellyfinUsername || r.requestedBy?.username || '?',
    },
    // only the copy asked for counts as "arrived"; the other copy's id joins in for who watched it
    itemIds: first ? [first, ...(other ? [other] : [])] : [],
    arrivedAt: Number.isFinite(added) ? added : null,
  }
}

const chunks = <T,>(list: readonly T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size))

async function readItems(api: Api, ids: readonly string[], signal?: AbortSignal): Promise<Map<string, ItemInfo>> {
  const out = new Map<string, ItemInfo>()
  for (const part of chunks(ids, ID_CHUNK)) {
    const res = await getLibraryApi(api).getItems({ ids: part, fields: ['MediaSources'], enableUserData: false }, { signal })
    for (const it of res.data.Items ?? []) out.set(normal(it.Id), toItemInfo(it))
  }
  return out
}

const normal = (id: string | null | undefined) => (id ?? '').replace(/-/g, '').toLowerCase()

export function toItemInfo(it: BaseItemDto): ItemInfo {
  const size = it.MediaSources?.[0]?.Size
  return {
    title: it.Name ?? '',
    year: it.ProductionYear ?? null,
    kind: it.Type === 'Series' ? 'tv' : 'movie',
    imageTag: it.ImageTags?.Primary ?? null,
    sizeBytes: it.Type === 'Movie' && typeof size === 'number' ? size : null,
  }
}

/** One person's state on an item from its UserData: finished, started (some progress), or nothing. */
export function viewingOf(userId: string, it: BaseItemDto): Viewing | null {
  const d = it.UserData
  if (!d) return null
  const last = d.LastPlayedDate ? Date.parse(d.LastPlayedDate) : Number.NaN
  const lastAt = Number.isFinite(last) ? last : null
  if (d.Played) return { userId, state: 'finished', lastAt, firstAt: null }
  if ((d.PlaybackPositionTicks ?? 0) > 0 || (d.PlayedPercentage ?? 0) > 0) return { userId, state: 'started', lastAt, firstAt: null }
  return null
}

/** Every person's state on the given items, by item id (one call per person per 100 items). */
async function readViews(api: Api, users: readonly UserDto[], ids: readonly string[], signal?: AbortSignal): Promise<Map<string, Viewing[]>> {
  const out = new Map<string, Viewing[]>()
  for (const u of users) {
    const uid = normal(u.Id)
    if (!uid) continue
    for (const part of chunks(ids, ID_CHUNK)) {
      const res = await getLibraryApi(api).getItems({ userId: u.Id, ids: part, enableUserData: true, enableImages: false, fields: [] }, { signal })
      for (const it of res.data.Items ?? []) {
        const v = viewingOf(uid, it)
        if (!v) continue
        const id = normal(it.Id)
        out.set(id, [...(out.get(id) ?? []), v])
      }
    }
  }
  return out
}

/** The constant statement Playback Reporting answers with each person's first play of each item. */
export const FIRST_PLAYS_QUERY = 'SELECT ItemId, UserId, MIN(DateCreated) FROM PlaybackActivity GROUP BY ItemId, UserId'

/** First plays by item and person (Playback Reporting), "itemId|userId" → UTC ms. */
async function readFirstPlays(api: Api): Promise<Map<string, number>> {
  const offset = await readServerOffset(api)
  const rows = (await select(api, FIRST_PLAYS_QUERY)).results ?? []
  const out = new Map<string, number>()
  for (const r of rows) {
    const at = fromServerLocal(r[2] ?? '', offset)
    if (Number.isFinite(at)) out.set(`${normal(r[0])}|${normal(r[1])}`, at)
  }
  return out
}

export interface StatisticsData {
  mode: StatsMode
  requests: StatsRequest[] | undefined
  items: Map<string, ItemInfo>
  views: Map<string, Viewing[]>
  people: Map<string, string>
  titles: Map<string, { title: string; year: number | null }>
  /** Reading Seerr's request pages: the page being read and how many there are. */
  progress: { page: number; pages: number } | null
  loading: boolean
  error: unknown
  updatedAt: number
  /** Playback Reporting answered (first plays are known). */
  firstPlays: boolean
  refresh: () => void
}

export function useStatistics(): StatisticsData {
  const api = useApi()
  const qc = useQueryClient()
  const mode = useStatsMode()
  const users = useUsersList()
  const plugins = usePlugins()
  const pr = playbackReportingActive(plugins.data) === true
  const [progress, setProgress] = useState<{ page: number; pages: number } | null>(null)

  const requests = useQuery({
    queryKey: statsKey('requests'),
    enabled: mode === 'full',
    staleTime: STATS_STALE_MS,
    gcTime: 3 * STATS_STALE_MS,
    retry: false,
    queryFn: async ({ signal }) => {
      const all: MediaRequest[] = []
      let pages = 1
      for (let page = 1; page <= pages; page++) {
        setProgress({ page, pages })
        const res = await seerrApi.requests({ signal, query: { take: PAGE, skip: (page - 1) * PAGE, filter: 'all', sort: 'added' } })
        all.push(...(res.results ?? []))
        pages = Math.max(1, res.pageInfo?.pages ?? 1)
      }
      setProgress(null)
      return all.map(toStatsRequest)
    },
  })

  const ids = useMemo(() => [...new Set((requests.data ?? []).flatMap((r) => r.itemIds.map(normal)))].sort(), [requests.data])
  const idsKey = ids.join(',')
  const library = useQuery({
    queryKey: statsKey('library', idsKey, String(users.data?.length ?? 0), pr ? 'pr' : 'nopr'),
    enabled: mode === 'full' && !!requests.data && !!users.data && plugins.data !== undefined,
    staleTime: STATS_STALE_MS,
    gcTime: 3 * STATS_STALE_MS,
    retry: false,
    queryFn: async ({ signal }) => {
      const items = await readItems(api, ids, signal)
      const views = await readViews(api, users.data ?? [], ids, signal)
      if (pr) {
        const first = await readFirstPlays(api).catch(() => new Map<string, number>())
        for (const [id, list] of views) for (const v of list) v.firstAt = first.get(`${id}|${v.userId}`) ?? null
      }
      return { items, views }
    },
  })

  // titles not in the library yet, from Seerr (a few dozen at most; the rest read "Unknown title")
  const missing = useMemo(
    () =>
      (requests.data ?? [])
        .filter((r) => r.itemIds.length === 0 && r.tmdbId != null)
        .map((r) => `${r.kind}:${r.tmdbId}`)
        .filter((k, i, a) => a.indexOf(k) === i)
        .slice(0, TITLE_LOOKUPS),
    [requests.data],
  )
  const titles = useQuery({
    queryKey: statsKey('titles', missing.join(',')),
    enabled: mode === 'full' && missing.length > 0,
    staleTime: STATS_STALE_MS,
    retry: false,
    queryFn: async ({ signal }) => {
      const out = new Map<string, { title: string; year: number | null }>()
      for (const key of missing) {
        const [kind, id] = key.split(':') as ['movie' | 'tv', string]
        try {
          if (kind === 'movie') {
            const m = await seerrApi.movie(Number(id), { signal })
            out.set(key, { title: m.title ?? '', year: m.releaseDate ? Number(m.releaseDate.slice(0, 4)) || null : null })
          } else {
            const s = await seerrApi.tv(Number(id), { signal })
            out.set(key, { title: s.name ?? '', year: s.firstAirDate ? Number(s.firstAirDate.slice(0, 4)) || null : null })
          }
        } catch {
          // a title Seerr cannot name stays "Unknown title"
        }
      }
      return out
    },
  })

  const people = useMemo(() => new Map((users.data ?? []).map((u) => [normal(u.Id), u.Name ?? '?'])), [users.data])
  const refresh = useCallback(() => void qc.invalidateQueries({ queryKey: statsKey() }), [qc])

  return {
    mode,
    requests: requests.data,
    items: library.data?.items ?? new Map(),
    views: library.data?.views ?? new Map(),
    people,
    titles: titles.data ?? new Map(),
    progress,
    loading: mode === 'checking' || (mode === 'full' && (requests.isPending || (requests.data != null && requests.data.length > 0 && library.isPending))),
    error: requests.error ?? library.error,
    updatedAt: Math.max(requests.dataUpdatedAt, library.dataUpdatedAt),
    firstPlays: pr,
    refresh,
  }
}
