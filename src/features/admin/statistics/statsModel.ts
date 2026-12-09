// Statistics' pure figures (board "Statistics (admin)", docs/spec/admin/statistics-research.md): one row per Seerr request with who asked, when it arrived, whether the requester and others watched it, the tiles, the filter chips with their counts, and each person's requests.

const DAY = 86_400_000

/** Seerr request status: 1 pending, 2 approved, 3 declined, 4 failed, 5 completed. */
export type RequestStatus = 'pending' | 'approved' | 'declined' | 'failed'
/** Where a request stands for this page: in the library, or not (yet). */
export type RequestState = 'arrived' | RequestStatus

export interface StatsRequest {
  id: number
  /** UTC ms. */
  createdAt: number
  status: number
  kind: 'movie' | 'tv'
  is4k: boolean
  tmdbId: number | null
  requester: { seerrId: number | null; jellyfinId: string | null; name: string }
  /** Jellyfin item ids of the title: the copy asked for first, then the other quality (a 4K copy counts as the same title). */
  itemIds: string[]
  /** When the title reached the library (Seerr's mediaAddedAt), UTC ms. */
  arrivedAt: number | null
}

export interface ItemInfo {
  title: string
  year: number | null
  kind: 'movie' | 'tv'
  imageTag: string | null
  /** Movies only (a show's size is the sum of its episodes, not read here). */
  sizeBytes: number | null
}

export type WatchState = 'finished' | 'started'

export interface Viewing {
  userId: string
  state: WatchState
  /** Latest play (UserData.LastPlayedDate). */
  lastAt: number | null
  /** First play (Playback Reporting only). */
  firstAt: number | null
}

export interface Person {
  id: string
  name: string
}

export interface Viewer {
  person: Person
  state: WatchState
  lastAt: number | null
}

export interface RequestRow {
  id: number
  title: string
  year: number | null
  kind: 'movie' | 'tv'
  is4k: boolean
  /** The item to show a poster of and to link to; null while it is not in the library. */
  itemId: string | null
  imageTag: string | null
  requester: Person
  requestedAt: number
  state: RequestState
  arrivedAt: number | null
  requesterWatched: WatchState | 'no'
  /** Other people who finished or started it: finished first, then the latest play first. */
  others: Viewer[]
  /** Days from arrival to anyone's first play; null when unknown (no Playback Reporting) or not watched. */
  daysToFirst: number | null
  sizeBytes: number | null
}

export const OLDER_THAN_DAYS = [7, 30, 60, 90] as const
export const PERIODS = [30, 90, 365, 0] as const
export type Period = (typeof PERIODS)[number]
export const CHIPS = ['all', 'own', 'others', 'nobody', 'waiting'] as const
export type Chip = (typeof CHIPS)[number]
export const SORTS = ['newest', 'oldest'] as const
export type Sort = (typeof SORTS)[number]

const normal = (id: string | null | undefined) => (id ?? '').replace(/-/g, '').toLowerCase()

export function requestState(r: Pick<StatsRequest, 'status' | 'itemIds'>): RequestState {
  if (r.itemIds.length > 0) return 'arrived'
  if (r.status === 3) return 'declined'
  if (r.status === 4) return 'failed'
  if (r.status === 1) return 'pending'
  return 'approved'
}

/**
 * The page's rows. `views` holds every person's state per Jellyfin item id; `items` the titles in the library;
 * `titles` the names of titles not in it yet (from Seerr, by "movie:123" / "tv:456").
 */
export function buildRows(
  requests: readonly StatsRequest[],
  items: ReadonlyMap<string, ItemInfo>,
  views: ReadonlyMap<string, readonly Viewing[]>,
  people: ReadonlyMap<string, string>,
  titles: ReadonlyMap<string, { title: string; year: number | null }>,
  unknownTitle: string,
): RequestRow[] {
  return requests.map((r) => {
    const state = requestState(r)
    const ids = r.itemIds.map(normal)
    const info = ids.map((id) => items.get(id)).find(Boolean) ?? null
    const seerrTitle = r.tmdbId != null ? titles.get(`${r.kind}:${r.tmdbId}`) : undefined
    const me = normal(r.requester.jellyfinId)
    // one entry per person: finished beats started, the latest play wins
    const byPerson = new Map<string, Viewing>()
    for (const id of ids)
      for (const v of views.get(id) ?? []) {
        const uid = normal(v.userId)
        const had = byPerson.get(uid)
        if (!had) byPerson.set(uid, { ...v, userId: uid })
        else
          byPerson.set(uid, {
            userId: uid,
            state: had.state === 'finished' || v.state === 'finished' ? 'finished' : 'started',
            lastAt: Math.max(had.lastAt ?? 0, v.lastAt ?? 0) || null,
            firstAt: Math.min(had.firstAt ?? Infinity, v.firstAt ?? Infinity) === Infinity ? null : Math.min(had.firstAt ?? Infinity, v.firstAt ?? Infinity),
          })
      }
    const mine = me ? byPerson.get(me) : undefined
    const others: Viewer[] = [...byPerson.values()]
      .filter((v) => v.userId !== me)
      .map((v) => ({ person: { id: v.userId, name: people.get(v.userId) ?? '?' }, state: v.state, lastAt: v.lastAt }))
      .sort((a, b) => (a.state === b.state ? (b.lastAt ?? 0) - (a.lastAt ?? 0) : a.state === 'finished' ? -1 : 1))
    const firsts = [...byPerson.values()].map((v) => v.firstAt).filter((x): x is number => x != null)
    const first = firsts.length > 0 ? Math.min(...firsts) : null
    return {
      id: r.id,
      title: info?.title ?? seerrTitle?.title ?? unknownTitle,
      year: info?.year ?? seerrTitle?.year ?? null,
      kind: info?.kind ?? r.kind,
      is4k: r.is4k,
      itemId: state === 'arrived' ? (ids.find((id) => items.has(id)) ?? ids[0] ?? null) : null,
      imageTag: info?.imageTag ?? null,
      requester: { id: me || `seerr:${r.requester.seerrId ?? r.requester.name}`, name: r.requester.name },
      requestedAt: r.createdAt,
      state,
      arrivedAt: state === 'arrived' ? r.arrivedAt : null,
      requesterWatched: mine?.state ?? 'no',
      others,
      daysToFirst: first != null && r.arrivedAt != null ? Math.max(0, Math.floor((first - r.arrivedAt) / DAY)) : null,
      sizeBytes: info?.sizeBytes ?? null,
    }
  })
}

/** Nobody started it, the requester included. */
export const nobodyStarted = (r: RequestRow) => r.state === 'arrived' && r.requesterWatched === 'no' && r.others.length === 0
const someoneElseFinished = (r: RequestRow) => r.others.some((o) => o.state === 'finished')

/** Arrived at least `days` days before `now` (an unknown arrival counts as long ago). */
const arrivedBefore = (r: RequestRow, days: number, now: number) => r.state === 'arrived' && (r.arrivedAt == null || now - r.arrivedAt >= days * DAY)

/** Whether a row belongs under a chip. "Nobody watched" also needs the arrival to be `olderThan` days back. */
export function inChip(r: RequestRow, chip: Chip, olderThan: number, now: number): boolean {
  switch (chip) {
    case 'all':
      return true
    case 'own':
      return r.state === 'arrived' && r.requesterWatched === 'finished'
    case 'others':
      return r.state === 'arrived' && r.requesterWatched !== 'finished' && someoneElseFinished(r)
    case 'nobody':
      return nobodyStarted(r) && arrivedBefore(r, olderThan, now)
    case 'waiting':
      return r.state !== 'arrived'
  }
}

/** The rows of the period (days back from `now`, 0 = all time) and of one requester (null = everyone). */
export function scope(rows: readonly RequestRow[], period: number, person: string | null, now: number): RequestRow[] {
  return rows.filter((r) => (period === 0 || now - r.requestedAt <= period * DAY) && (person == null || r.requester.id === person))
}

export function chipCounts(rows: readonly RequestRow[], olderThan: number, now: number): Record<Chip, number> {
  const out = { all: 0, own: 0, others: 0, nobody: 0, waiting: 0 }
  for (const r of rows) for (const c of CHIPS) if (inChip(r, c, olderThan, now)) out[c]++
  return out
}

/** What the table shows: the chip's rows matching the search, in the chosen order. */
export function visibleRows(rows: readonly RequestRow[], chip: Chip, olderThan: number, query: string, sort: Sort, now: number, lang: string): RequestRow[] {
  const q = query.trim().toLocaleLowerCase(lang)
  const kept = rows.filter((r) => inChip(r, chip, olderThan, now) && (!q || r.title.toLocaleLowerCase(lang).includes(q)))
  if (sort === 'newest') return kept.sort((a, b) => b.requestedAt - a.requestedAt)
  // arrived longest ago first; titles not in the library last, newest request first among them
  return kept.sort((a, b) => (a.arrivedAt ?? Infinity) - (b.arrivedAt ?? Infinity) || b.requestedAt - a.requestedAt)
}

export interface Tiles {
  requests: number
  arrived: number
  own: number
  others: number
  /** Arrived 30+ days ago and nobody started it. */
  stale: number
}

export function tiles(rows: readonly RequestRow[], now: number): Tiles {
  const arrived = rows.filter((r) => r.state === 'arrived')
  return {
    requests: rows.length,
    arrived: arrived.length,
    own: arrived.filter((r) => r.requesterWatched === 'finished').length,
    others: arrived.filter(someoneElseFinished).length,
    stale: rows.filter((r) => inChip(r, 'nobody', 30, now)).length,
  }
}

export interface PersonRequests {
  person: Person
  requests: number
  arrived: number
  waiting: number
  declined: number
  failed: number
  /** Shares (0–1) of their arrived requests; null when none arrived. */
  own: number | null
  others: number | null
  last: number
}

/** Each requester's requests, the most requests first. */
export function byRequester(rows: readonly RequestRow[]): PersonRequests[] {
  const map = new Map<string, PersonRequests & { ownN: number; othersN: number }>()
  for (const r of rows) {
    const p =
      map.get(r.requester.id) ??
      { person: r.requester, requests: 0, arrived: 0, waiting: 0, declined: 0, failed: 0, own: null, others: null, last: 0, ownN: 0, othersN: 0 }
    p.requests++
    p.last = Math.max(p.last, r.requestedAt)
    if (r.state === 'arrived') {
      p.arrived++
      if (r.requesterWatched === 'finished') p.ownN++
      if (someoneElseFinished(r)) p.othersN++
    } else if (r.state === 'declined') p.declined++
    else if (r.state === 'failed') p.failed++
    else p.waiting++
    map.set(r.requester.id, p)
  }
  return [...map.values()]
    .map(({ ownN, othersN, ...p }) => ({ ...p, own: p.arrived ? ownN / p.arrived : null, others: p.arrived ? othersN / p.arrived : null }))
    .sort((a, b) => b.requests - a.requests || b.last - a.last)
}

/** A whole percentage of a share; "–" when there is nothing to share. */
export const percent = (share: number | null, lang: string) => (share == null ? '–' : new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format(share))
