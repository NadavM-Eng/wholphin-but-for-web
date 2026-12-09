// Checks Seerr's "in your library" against the person's Jellyfin libraries: a title that is not there any more is marked Deleted (requestable, no Play) before any viewer page sees it.
import type { Api } from '@jellyfin/sdk'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { isUuid, normalizeId } from '../../lib/ids'
import { getSession } from '../session'
import { seerrApi } from './endpoints'
import { SeerrAvailability } from './status'
import type { MediaInfo } from './types'

/*
 * Seerr keeps a title "Available" while Jellyfin answers its stored id, and Jellyfin keeps answering ids of items that
 * left the library: asked by id (`/Items?ids=`, also with a library as parent, or `isMissing=false`) such a ghost
 * comes back as a normal file item with media sources, though no library lists it and its file is gone. Seerr's own
 * daily "Media Availability Sync" asks exactly that way, so it never marks those titles Deleted. Only the library
 * listing tells: every viewer read of Seerr goes through `checkLibrary`, which matches Seerr's Jellyfin ids against
 * the films and shows the person's libraries list (ids and TMDB / TVDB ids only, one paged call, kept a minute). An id
 * not listed is dropped and Available / Partly available becomes Deleted, shown as "not in the library" with Request;
 * a title listed under a new id (added again) gets that id; an id of an episode or season of a listed show counts as
 * listed (Seerr matches some films to such an episode). A failed listing keeps Seerr's answer as it is. An item
 * still listed whose file is gone (no library scan since) is the player's to report.
 */

/** How long one listing of the person's libraries is reused. */
export const INDEX_TTL_MS = 60_000
/** Items per listing call. */
const PAGE = 2000

type Kind = 'movie' | 'tv'

/** The films and shows the person's libraries list. */
export interface LibraryIndex {
  /** Normalised item ids. */
  ids: ReadonlySet<string>
  /** `movie:tmdb:603` / `tv:tmdb:1399` / `tv:tvdb:81189` to the item id. */
  byProvider: ReadonlyMap<string, string>
}

export interface LibraryLookup {
  index(): Promise<LibraryIndex>
  /** For ids the listing lacks: the show each one is an episode or season of (normalised), or null. */
  seriesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string | null>>
}

/** Ids per by-id call. */
const CHUNK = 80

/** The index of a listing; virtual items (placeholders without a file) do not count. */
export function buildIndex(items: readonly BaseItemDto[]): LibraryIndex {
  const ids = new Set<string>()
  const byProvider = new Map<string, string>()
  for (const it of items) {
    if (!it.Id || it.LocationType === 'Virtual') continue
    const id = normalizeId(it.Id)
    ids.add(id)
    const kind: Kind | null = it.Type === 'Movie' ? 'movie' : it.Type === 'Series' ? 'tv' : null
    const p = it.ProviderIds ?? {}
    if (kind && p.Tmdb) byProvider.set(`${kind}:tmdb:${p.Tmdb}`, id)
    if (kind === 'tv' && p.Tvdb) byProvider.set(`tv:tvdb:${p.Tvdb}`, id)
  }
  return { ids, byProvider }
}

/** The library listing of the signed-in person, shared by all callers and kept `INDEX_TTL_MS`. */
export function jellyfinLookup(api: Api, userId: string | undefined, now: () => number = Date.now): LibraryLookup {
  let cached: { at: number; index: Promise<LibraryIndex> } | null = null
  const load = async (): Promise<LibraryIndex> => {
    const items: BaseItemDto[] = []
    for (let start = 0; ; start += PAGE) {
      const res = await getLibraryApi(api).getItems({
        userId,
        includeItemTypes: ['Movie', 'Series'],
        recursive: true,
        fields: ['ProviderIds'],
        startIndex: start,
        limit: PAGE,
        enableImages: false,
        enableUserData: false,
        enableTotalRecordCount: true,
      })
      const page = res.data.Items ?? []
      items.push(...page)
      if (page.length < PAGE || items.length >= (res.data.TotalRecordCount ?? 0)) break
    }
    return buildIndex(items)
  }
  const homes = new Map<string, { at: number; series: string | null }>()
  return {
    async seriesOf(ids) {
      const t = now()
      const ask = [...new Set(ids)].filter((id) => {
        const c = homes.get(id)
        return !c || t - c.at > INDEX_TTL_MS
      })
      for (let i = 0; i < ask.length; i += CHUNK) {
        const part = ask.slice(i, i + CHUNK)
        const res = await getLibraryApi(api).getItems({ userId, ids: part, enableImages: false, enableUserData: false, enableTotalRecordCount: false })
        const found = new Map((res.data.Items ?? []).map((it) => [normalizeId(it.Id ?? ''), it] as const))
        for (const id of part) {
          const it = found.get(id)
          const series = it && (it.Type === 'Episode' || it.Type === 'Season') && it.SeriesId ? normalizeId(it.SeriesId) : null
          homes.set(id, { at: t, series })
        }
      }
      return new Map(ids.map((id) => [id, homes.get(id)?.series ?? null]))
    },
    index() {
      const t = now()
      if (!cached || t - cached.at > INDEX_TTL_MS) {
        const index = load()
        const entry = { at: t, index }
        cached = entry
        // a failed listing is not kept: the next read asks again
        index.catch(() => {
          if (cached === entry) cached = null
        })
      }
      return cached.index
    },
  }
}

let shared: { key: string; lookup: LibraryLookup } | null = null

/** The lookup for the current Jellyfin session (null when signed out). */
function currentLookup(): LibraryLookup | null {
  const s = getSession()
  if (!s) return null
  const key = `${s.api.basePath}|${s.user.id}`
  if (shared?.key !== key) shared = { key, lookup: jellyfinLookup(s.api, s.user.id) }
  return shared.lookup
}

/** A Seerr media record found in an answer, with the kind of title around it. */
interface Found {
  info: MediaInfo
  kind: Kind | null
  /** The TMDB season list beside the record (TV details), whose statuses follow the record's. */
  seasons: { status?: number; status4k?: number }[] | null
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

const looksLikeMedia = (v: Record<string, unknown>) =>
  'jellyfinMediaId' in v || 'jellyfinMediaId4k' in v || ('tmdbId' in v && 'status' in v)

const kindOf = (o: Record<string, unknown>): Kind | null => {
  const t = o.mediaType ?? o.type
  if (t === 'movie' || t === 'tv') return t
  if (typeof o.title === 'string') return 'movie'
  if (typeof o.name === 'string' && ('firstAirDate' in o || 'numberOfSeasons' in o)) return 'tv'
  return null
}

/** Every media record in a Seerr answer (`mediaInfo` of results and details, `media` of requests). */
export function collectMedia(root: unknown): Found[] {
  const out: Found[] = []
  const seen = new Set<object>()
  const walk = (v: unknown, parent: Record<string, unknown> | null) => {
    if (!isRecord(v) || seen.has(v)) return
    seen.add(v)
    if (Array.isArray(v)) {
      for (const x of v) walk(x, parent)
      return
    }
    if (looksLikeMedia(v) && parent) {
      const seasons = parent.mediaInfo === v && Array.isArray(parent.seasons) ? (parent.seasons as Found['seasons']) : null
      out.push({ info: v as MediaInfo, kind: kindOf(parent), seasons })
    }
    for (const [k, x] of Object.entries(v)) {
      // a record's own request list names the same record again
      if (k === 'requests' && looksLikeMedia(v)) continue
      walk(x, v)
    }
  }
  walk(root, null)
  return out
}

const AVAILABLE: readonly number[] = [SeerrAvailability.AVAILABLE, SeerrAvailability.PARTIALLY_AVAILABLE]
const gone = (s: number | undefined) => (s != null && AVAILABLE.includes(s) ? SeerrAvailability.DELETED : s)

/** One copy (normal or 4K) of a record whose Jellyfin item is gone: no id, and not in the library any more. */
function markGone(f: Found, is4k: boolean) {
  const idKey = is4k ? 'jellyfinMediaId4k' : 'jellyfinMediaId'
  const stKey = is4k ? 'status4k' : 'status'
  f.info[idKey] = null
  f.info[stKey] = gone(f.info[stKey])
  for (const s of f.info.seasons ?? []) s[stKey] = gone(s[stKey])
  for (const s of f.seasons ?? []) s[stKey] = gone(s[stKey])
}

const idOf = (v: string | null | undefined) => (isUuid(v) ? normalizeId(v) : null)

/** The id of a title the libraries list under another id than Seerr's (added again), or null. */
function listedAgain(index: LibraryIndex, f: Found): string | null {
  if (!f.kind) return null
  const tmdb = f.info.tmdbId != null ? index.byProvider.get(`${f.kind}:tmdb:${f.info.tmdbId}`) : undefined
  const tvdb = f.kind === 'tv' && f.info.tvdbId != null ? index.byProvider.get(`tv:tvdb:${f.info.tvdbId}`) : undefined
  return tmdb ?? tvdb ?? null
}

const inLibrary = (s: number | undefined) => s != null && AVAILABLE.includes(s)

/**
 * Corrects the media records of a Seerr answer in place against the person's libraries and returns it. Without a
 * Jellyfin session, or when the listing fails, the answer is returned unchanged. `signal` only stops the wait.
 */
export async function checkLibrary<T>(answer: T, signal?: AbortSignal, lookup: LibraryLookup | null = currentLookup()): Promise<T> {
  if (!lookup) return answer
  const found = collectMedia(answer)
  const needs = (f: Found) => !!f.info.jellyfinMediaId || !!f.info.jellyfinMediaId4k || inLibrary(f.info.status) || inLibrary(f.info.status4k)
  if (!found.some(needs)) return answer
  let index: LibraryIndex
  try {
    index = await lookup.index()
  } catch {
    return answer
  }
  // Seerr can match a film to an episode of a listed show (a film filed as a special): that counts as in the library
  const unlisted = found
    .flatMap((f) => [idOf(f.info.jellyfinMediaId), idOf(f.info.jellyfinMediaId4k)])
    .filter((x): x is string => !!x && !index.ids.has(x))
  let homes: ReadonlyMap<string, string | null>
  try {
    homes = unlisted.length ? await lookup.seriesOf(unlisted) : new Map()
  } catch {
    return answer
  }
  if (signal?.aborted) return answer
  const listed = (id: string) => index.ids.has(id) || index.ids.has(homes.get(id) ?? '')
  for (const f of found) {
    const id = idOf(f.info.jellyfinMediaId)
    if (!id || !listed(id)) {
      const again = listedAgain(index, f)
      if (again) f.info.jellyfinMediaId = again
      else if (id || inLibrary(f.info.status)) markGone(f, false)
    }
    const id4k = idOf(f.info.jellyfinMediaId4k)
    if ((id4k && !listed(id4k)) || (!id4k && inLibrary(f.info.status4k))) markGone(f, true)
  }
  return answer
}

/** Wraps one Seerr read so its answer is checked against Jellyfin (its last argument's `signal` cancels the lookup). */
function checked<A extends unknown[], R>(fn: (...a: A) => Promise<R>): (...a: A) => Promise<R> {
  return async (...a) => {
    const last: unknown = a[a.length - 1]
    const signal = isRecord(last) && last.signal instanceof AbortSignal ? last.signal : undefined
    return checkLibrary(await fn(...a), signal)
  }
}

/**
 * The Seerr reads of the viewer pages (Discover, search, Request content), checked against Jellyfin. Admin Statistics
 * keeps using `seerrApi` directly: it wants Seerr's history as it is.
 */
export const seerrRead = {
  trending: checked(seerrApi.trending),
  discoverMovies: checked(seerrApi.discoverMovies),
  discoverTv: checked(seerrApi.discoverTv),
  upcomingMovies: checked(seerrApi.upcomingMovies),
  upcomingTv: checked(seerrApi.upcomingTv),
  search: checked(seerrApi.search),
  movie: checked(seerrApi.movie),
  tv: checked(seerrApi.tv),
  movieSimilar: checked(seerrApi.movieSimilar),
  movieRecommendations: checked(seerrApi.movieRecommendations),
  tvSimilar: checked(seerrApi.tvSimilar),
  tvRecommendations: checked(seerrApi.tvRecommendations),
  personCombinedCredits: checked(seerrApi.personCombinedCredits),
  requests: checked(seerrApi.requests),
}
