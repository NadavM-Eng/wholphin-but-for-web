// Invented Seerr answers for the Request content screenshot scenes (the R-* boards' titles, English and Hebrew): search results with every status, the person's requests, show details and a gradient poster.
// Self-contained (type imports only, extensions written out) because the screenshot scenes load it under Node.
import type { MediaRequest, MovieDetails, SearchResult, TvDetails } from '../../api/seerr/types.ts'

/** The Seerr user the scenes sign in as. */
export const FIXTURE_USER_ID = 42
const OTHER = 77

type Lang = 'en' | 'he'

/** [tmdb id, type, English title, Hebrew title (null: the service has no Hebrew one), year, seasons, poster colours] */
type Title = [number, 'movie' | 'tv', string, string | null, number, number, [string, string]]

const T = {
  night: [9001, 'movie', 'The Harbor at Night', 'הנמל בלילה', 2025, 0, ['#2b3a78', '#3a1d4a']],
  lights: [9002, 'tv', 'Harbor Lights', 'אורות הנמל', 2026, 4, ['#2f7a5a', '#1d2a44']],
  glass: [9003, 'tv', 'The Glass Harbor', null, 2022, 3, ['#6e7a2a', '#1f3d1a']],
  kings: [9004, 'movie', 'Harbor Kings', 'מלכי הנמל', 2024, 0, ['#2b3a78', '#3a1d4a']],
  road: [9005, 'movie', 'Safe Harbor Road', 'דרך הנמל הבטוח', 2023, 0, ['#6a2f7a', '#3a1d2a']],
  north: [9006, 'tv', 'Northern Harbor', null, 2021, 2, ['#7a2f2f', '#3a3a1d']],
  copper: [9007, 'tv', 'Copper Valley', 'עמק הנחושת', 2026, 4, ['#7a6a2a', '#1d3a1d']],
  ledger: [9008, 'movie', 'The Winter Ledger', 'פנקס החורף', 2026, 0, ['#7a2f2f', '#3a3a1d']],
  moons: [9009, 'tv', 'Paper Moons', null, 2026, 1, ['#6a2f7a', '#3a1d2a']],
} satisfies Record<string, Title>

const at = (day: string) => `${day}T10:00:00.000Z`
const user = (id: number) => ({ id, displayName: id === FIXTURE_USER_ID ? 'test' : 'someone' })
const poster = (t: Title) => `/fixture-${t[0]}.jpg`
const titleOf = (t: Title, lang: Lang) => (lang === 'he' && t[3]) || t[2]
// made-up Jellyfin ids: the tmdb id, zero-padded (digits are valid hex)
const ID = (n: number) => String(n).padStart(32, '0')

// requests
const kingsReq: MediaRequest = { id: 501, status: 1, type: 'movie', createdAt: at('2026-12-06'), requestedBy: user(FIXTURE_USER_ID), media: { tmdbId: T.kings[0], status: 2 } }
const ledgerReq: MediaRequest = { id: 502, status: 1, type: 'movie', createdAt: at('2026-12-07'), requestedBy: user(FIXTURE_USER_ID), media: { tmdbId: T.ledger[0], status: 2 } }
const copperReq: MediaRequest = {
  id: 503,
  status: 2,
  type: 'tv',
  createdAt: at('2026-11-30'),
  requestedBy: user(FIXTURE_USER_ID),
  media: { tmdbId: T.copper[0], status: 4 },
  seasons: [{ seasonNumber: 2, status: 2 }],
}
const moonsReq: MediaRequest = {
  id: 504,
  status: 5,
  type: 'tv',
  createdAt: at('2026-11-21'),
  requestedBy: user(FIXTURE_USER_ID),
  media: { tmdbId: T.moons[0], status: 5, jellyfinMediaId: ID(9009) },
  seasons: [{ seasonNumber: 1, status: 5 }],
}
const northReq: MediaRequest = {
  id: 505,
  status: 3,
  type: 'tv',
  createdAt: at('2026-11-15'),
  requestedBy: user(FIXTURE_USER_ID),
  media: { tmdbId: T.north[0], status: 1 },
  seasons: [{ seasonNumber: 1, status: 3 }],
}
const roadReq: MediaRequest = { id: 506, status: 2, type: 'movie', createdAt: at('2026-12-01'), requestedBy: user(OTHER), media: { tmdbId: T.road[0], status: 3 } }

/** The person's own requests, newest first (GET /request). */
export function fixtureMyRequests(): MediaRequest[] {
  return [ledgerReq, kingsReq, copperReq, moonsReq, northReq]
}

/** Seerr's media record of each title (absent: nobody asked). */
function mediaOf(t: Title) {
  switch (t) {
    case T.glass:
      return { tmdbId: t[0], status: 5, jellyfinMediaId: ID(9003) }
    case T.kings:
      return { tmdbId: t[0], status: 2 }
    case T.road:
      return { tmdbId: t[0], status: 3, requests: [roadReq] }
    case T.north:
      return { tmdbId: t[0], status: 1, requests: [northReq] }
    case T.copper:
      return {
        tmdbId: t[0],
        status: 4,
        jellyfinMediaId: ID(9007),
        seasons: [
          { seasonNumber: 1, status: 5 },
          { seasonNumber: 2, status: 3 },
        ],
        requests: [copperReq],
      }
    case T.moons:
      return { tmdbId: t[0], status: 5, jellyfinMediaId: ID(9009) }
    default:
      return undefined
  }
}

const result = (t: Title, lang: Lang): SearchResult => {
  const title = titleOf(t, lang)
  const date = `${t[4]}-03-14`
  return {
    id: t[0],
    mediaType: t[1],
    posterPath: poster(t),
    ...(t[1] === 'movie' ? { title, releaseDate: date } : { name: title, firstAirDate: date }),
    mediaInfo: mediaOf(t),
  }
}

/** GET /search: the board's seven "harbor" results. */
export function fixtureSearch(lang: Lang): SearchResult[] {
  return [T.night, T.lights, T.glass, T.kings, T.road, T.north, T.copper].map((t) => result(t, lang))
}

const byId = (id: number): Title | undefined => Object.values(T).find((t) => t[0] === id)

/** GET /tv/{id}: seasons with episode counts, and Seerr's media record. */
export function fixtureTv(id: number, lang: Lang): TvDetails | null {
  const t = byId(id)
  if (!t || t[1] !== 'tv') return null
  const episodes = [10, 8, 8, 6]
  return {
    id: t[0],
    name: titleOf(t, lang),
    firstAirDate: `${t[4]}-03-14`,
    posterPath: poster(t),
    seasons: [{ seasonNumber: 0, episodeCount: 2 }, ...Array.from({ length: t[5] }, (_, i) => ({ seasonNumber: i + 1, episodeCount: episodes[i % 4] }))],
    mediaInfo: mediaOf(t),
  }
}

/** GET /movie/{id}. */
export function fixtureMovie(id: number, lang: Lang): MovieDetails | null {
  const t = byId(id)
  if (!t || t[1] !== 'movie') return null
  return { id: t[0], title: titleOf(t, lang), releaseDate: `${t[4]}-03-14`, posterPath: poster(t), mediaInfo: mediaOf(t) }
}

/** A poster for /fixture-<id>.jpg: the board's two-colour gradient. */
export function fixturePoster(path: string): string {
  const id = Number(/fixture-(\d+)/.exec(path)?.[1])
  const [a, b] = byId(id)?.[6] ?? ['#333', '#111']
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="144"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="96" height="144" fill="url(#g)"/></svg>`
}
