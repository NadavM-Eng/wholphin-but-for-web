// What a viewer may ask of Seerr through our server: the allowlist of method and path, each route's typed and bounded query, request bodies rebuilt from known fields, and other people's user records cut to a name and a picture.

/**
 * Design: docs/spec/auth/seerr-no-sign-in-plan.md 2; security review 9, M3, M5 and S1. Everything not listed here is
 * refused before Seerr is asked: settings (but the public ones), user administration, sign-in routes, watchlists,
 * media, issues, blocklists.
 */

/** Seerr's permission bits that our own checks read (Seerr 3.1.0 server/lib/permissions.ts). */
export const PERM = {
  ADMIN: 2,
  MANAGE_REQUESTS: 16,
  REQUEST: 32,
  AUTO_APPROVE: 128,
  AUTO_APPROVE_MOVIE: 256,
  AUTO_APPROVE_TV: 512,
  REQUEST_ADVANCED: 8192,
  REQUEST_MOVIE: 262144,
  REQUEST_TV: 524288,
} as const

/** Seerr's own rule: ADMIN passes every check. */
export function hasPerm(perms: number, bit: number): boolean {
  return (perms & PERM.ADMIN) !== 0 || (perms & bit) !== 0
}

/** Can request at all: Seerr's REQUEST, or both kinds separately. */
export function canRequest(perms: number): boolean {
  return hasPerm(perms, PERM.REQUEST) || ((perms & PERM.REQUEST_MOVIE) !== 0 && (perms & PERM.REQUEST_TV) !== 0)
}

/** May choose servers, quality profiles and folders, and see the Radarr and Sonarr details that come with them. */
export function isAdvanced(perms: number): boolean {
  return hasPerm(perms, PERM.REQUEST_ADVANCED) || hasPerm(perms, PERM.MANAGE_REQUESTS)
}

/** Whose requests Seerr approves at once (the admin panel shows it, security review 9, Q2). */
export function autoApproveOf(perms: number): 'all' | 'movies' | 'tv' | 'none' {
  if (hasPerm(perms, PERM.AUTO_APPROVE) || hasPerm(perms, PERM.MANAGE_REQUESTS)) return 'all'
  const m = (perms & PERM.AUTO_APPROVE_MOVIE) !== 0
  const t = (perms & PERM.AUTO_APPROVE_TV) !== 0
  if (m && t) return 'all'
  return m ? 'movies' : t ? 'tv' : 'none'
}

/** Control characters (C0 and DEL): never part of a query or a folder name. */
export function hasControlChars(v: string): boolean {
  for (const ch of v) {
    const c = ch.codePointAt(0)!
    if (c < 0x20 || c === 0x7f) return true
  }
  return false
}

type Check = (v: string) => boolean
const re = (r: RegExp): Check => (v) => r.test(v)
const intIn =
  (min: number, max: number): Check =>
  (v) =>
    /^\d{1,7}$/.test(v) && Number(v) >= min && Number(v) <= max

const Q = {
  page: intIn(1, 500),
  language: re(/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/),
  query: (v: string) => v.trim().length > 0 && v.length <= 200 && !hasControlChars(v),
  genre: re(/^\d{1,7}(?:,\d{1,7}){0,20}$/),
  sortBy: re(/^[a-z_]{1,40}\.(?:asc|desc)$/),
  voteAverageGte: re(/^\d{1,2}(?:\.\d{1,2})?$/),
  region: re(/^[A-Z]{2}$/),
  watchProviders: re(/^\d{1,7}(?:[,|]\d{1,7}){0,30}$/),
  status: re(/^\d{1,2}(?:\|\d{1,2}){0,10}$/),
  certification: re(/^[A-Za-z0-9-]{1,10}(?:\|[A-Za-z0-9-]{1,10}){0,10}$/),
  certificationMode: re(/^(?:exact|range)$/),
  // security review 9 asked for about 50; the calendar reads its own requests 100 at a time
  take: intIn(1, 100),
  skip: intIn(0, 100_000),
  requestFilter: re(/^(?:all|approved|available|pending|processing|unavailable|failed|deleted|completed)$/),
  requestSort: re(/^(?:added|modified)$/),
  direction: re(/^(?:asc|desc)$/),
  id: intIn(1, 999_999_999),
  mediaType: re(/^(?:movie|tv|all)$/),
} as const

type QuerySpec = Record<string, Check>

const PAGED: QuerySpec = { page: Q.page, language: Q.language }
const LANG: QuerySpec = { language: Q.language }
const DISCOVER: QuerySpec = {
  ...PAGED,
  genre: Q.genre,
  sortBy: Q.sortBy,
  voteAverageGte: Q.voteAverageGte,
  watchRegion: Q.region,
  watchProviders: Q.watchProviders,
  status: Q.status,
  certification: Q.certification,
  certificationCountry: Q.region,
  certificationMode: Q.certificationMode,
}
const REQUEST_LIST: QuerySpec = {
  take: Q.take,
  skip: Q.skip,
  filter: Q.requestFilter,
  sort: Q.requestSort,
  sortDirection: Q.direction,
  requestedBy: Q.id,
  mediaType: Q.mediaType,
}

/** What our server does besides forwarding (M5 and the rest of section 2). */
export type RuleKind = 'plain' | 'request_create' | 'request_edit' | 'request_delete' | 'own_quota' | 'service'

export interface ViewerRule {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE'
  pattern: RegExp
  query: QuerySpec
  /** Query keys that must be there. */
  required?: string[]
  kind: RuleKind
}

const ID = '([1-9]\\d{0,8})'
const r = (method: ViewerRule['method'], path: string, query: QuerySpec, kind: RuleKind = 'plain', required?: string[]): ViewerRule => ({
  method,
  pattern: new RegExp(`^${path}$`),
  query,
  kind,
  required,
})

export const VIEWER_RULES: readonly ViewerRule[] = [
  r('GET', '/settings/public', {}),
  r('GET', '/auth/me', {}),
  r('GET', '/search', { query: Q.query, ...PAGED }, 'plain', ['query']),
  r('GET', '/discover/trending', PAGED),
  r('GET', '/discover/movies', DISCOVER),
  r('GET', '/discover/tv', DISCOVER),
  r('GET', '/discover/movies/upcoming', PAGED),
  r('GET', '/discover/tv/upcoming', PAGED),
  r('GET', '/discover/genreslider/movie', LANG),
  r('GET', '/discover/genreslider/tv', LANG),
  r('GET', '/watchproviders/movies', { watchRegion: Q.region }),
  r('GET', '/watchproviders/tv', { watchRegion: Q.region }),
  r('GET', `/movie/${ID}`, LANG),
  r('GET', `/movie/${ID}/ratings`, {}),
  r('GET', `/movie/${ID}/similar`, PAGED),
  r('GET', `/movie/${ID}/recommendations`, PAGED),
  r('GET', `/tv/${ID}`, LANG),
  r('GET', `/tv/${ID}/ratings`, {}),
  r('GET', `/tv/${ID}/similar`, PAGED),
  r('GET', `/tv/${ID}/recommendations`, PAGED),
  r('GET', `/person/${ID}/combined_credits`, LANG),
  r('GET', '/request', REQUEST_LIST),
  r('POST', '/request', {}, 'request_create'),
  r('PUT', `/request/${ID}`, {}, 'request_edit'),
  r('DELETE', `/request/${ID}`, {}, 'request_delete'),
  r('GET', `/user/${ID}/quota`, {}, 'own_quota'),
  r('GET', '/service/radarr', {}, 'service'),
  r('GET', '/service/sonarr', {}, 'service'),
  r('GET', `/service/radarr/${ID}`, {}, 'service'),
  r('GET', `/service/sonarr/${ID}`, {}, 'service'),
]

export type RuleMatch = { rule: ViewerRule; path: string; id: number | null }

/** The rule for a method and a path below /wh-api/seerr (no query), or null: refused before Seerr is asked. */
export function findRule(method: string, path: string): RuleMatch | null {
  if (path.length > 120) return null
  for (const rule of VIEWER_RULES) {
    if (rule.method !== method) continue
    const m = rule.pattern.exec(path)
    if (m) return { rule, path, id: m[1] ? Number(m[1]) : null }
  }
  return null
}

/** The query Seerr gets: only the route's own keys, each checked; unknown keys are left out, a bad value is refused. */
export function buildQuery(rule: ViewerRule, incoming: URLSearchParams): URLSearchParams | null {
  const out = new URLSearchParams()
  for (const [k, check] of Object.entries(rule.query)) {
    const all = incoming.getAll(k)
    if (all.length > 1) return null
    const v = all[0]
    if (v === undefined) continue
    if (!check(v)) return null
    out.set(k, v)
  }
  for (const k of rule.required ?? []) if (!out.has(k)) return null
  return out
}

const isInt = (v: unknown, max = 999_999_999): v is number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= max
const optInt = (v: unknown) => v === undefined || v === null || isInt(v)

function seasons(v: unknown): number[] | 'all' | undefined | false {
  if (v === undefined) return undefined
  if (v === 'all') return 'all'
  if (!Array.isArray(v) || v.length > 200 || !v.every((s) => isInt(s, 1000))) return false
  return v as number[]
}

/** The advanced fields (Seerr stores them as sent and later uses them with Radarr and Sonarr). */
function advancedFields(b: Record<string, unknown>): Record<string, unknown> | false {
  const out: Record<string, unknown> = {}
  for (const k of ['serverId', 'profileId', 'languageProfileId'] as const) {
    if (b[k] === undefined) continue
    if (!optInt(b[k])) return false
    out[k] = b[k]
  }
  if (b.rootFolder !== undefined && b.rootFolder !== null) {
    if (typeof b.rootFolder !== 'string' || b.rootFolder.length > 255 || hasControlChars(b.rootFolder)) return false
    out.rootFolder = b.rootFolder
  } else if (b.rootFolder === null) out.rootFolder = null
  if (b.tags !== undefined) {
    if (!Array.isArray(b.tags) || b.tags.length > 50 || !b.tags.every((t) => isInt(t))) return false
    out.tags = b.tags
  }
  return out
}

/**
 * A new request's body, rebuilt: never `userId` (no one asks on someone else's behalf here), the advanced fields only
 * for those allowed to choose them. Null when the body is not a request.
 */
export function buildCreateBody(raw: unknown, advanced: boolean): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const b = raw as Record<string, unknown>
  if (b.mediaType !== 'movie' && b.mediaType !== 'tv') return null
  if (!isInt(b.mediaId) || b.mediaId < 1) return null
  const out: Record<string, unknown> = { mediaType: b.mediaType, mediaId: b.mediaId }
  const s = seasons(b.seasons)
  if (s === false) return null
  if (s !== undefined) out.seasons = s
  if (b.is4k !== undefined) {
    if (typeof b.is4k !== 'boolean') return null
    out.is4k = b.is4k
  }
  if (advanced) {
    const a = advancedFields(b)
    if (a === false) return null
    Object.assign(out, a)
  }
  return out
}

/** An edit's body, rebuilt; `mediaType` comes from the stored request, never from the browser (M5). */
export function buildEditBody(raw: unknown, storedMediaType: 'movie' | 'tv', advanced: boolean): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const b = raw as Record<string, unknown>
  const out: Record<string, unknown> = { mediaType: storedMediaType }
  const s = seasons(b.seasons)
  if (s === false) return null
  if (s !== undefined) out.seasons = s
  if (b.is4k !== undefined) {
    if (typeof b.is4k !== 'boolean') return null
    out.is4k = b.is4k
  }
  if (advanced) {
    const a = advancedFields(b)
    if (a === false) return null
    Object.assign(out, a)
  }
  return out
}

/** A Seerr user record (they carry e-mail, permissions, linked accounts): told apart from other objects by its fields. */
function isUserRecord(o: Record<string, unknown>): boolean {
  return typeof o.id === 'number' && ('email' in o || 'userType' in o || 'permissions' in o || 'jellyfinUserId' in o || 'plexUsername' in o)
}

/**
 * Security review 9, S1: every user record other than the viewer's own is cut to its id, display name and picture
 * (a title page carries every request on it, each with its requester's whole record). Returns a new value.
 */
export function scrubUsers(value: unknown, viewerSeerrId: number, depth = 0): unknown {
  if (depth > 64) return null
  if (Array.isArray(value)) return value.map((v) => scrubUsers(v, viewerSeerrId, depth + 1))
  if (!value || typeof value !== 'object') return value
  const o = value as Record<string, unknown>
  if (isUserRecord(o) && o.id !== viewerSeerrId) {
    return {
      id: o.id,
      // Seerr falls back to the e-mail for an account with no name of its own (entity/User.ts L267-271): never shown
      displayName: typeof o.displayName === 'string' && !o.displayName.includes('@') ? o.displayName : null,
      avatar: typeof o.avatar === 'string' ? o.avatar : null,
    }
  }
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o)) out[k] = scrubUsers(v, viewerSeerrId, depth + 1)
  return out
}
