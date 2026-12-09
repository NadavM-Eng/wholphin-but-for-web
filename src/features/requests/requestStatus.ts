// The Request content page's status rules: Seerr's media and request statuses mapped to one row status and at most one button, and the seasons dialog's locked and requestable seasons.
import {
  availabilityFrom,
  RequestStatus,
  requestStatusFrom,
  type Availability,
  type MediaInfo,
  type MediaRequest,
  type RequestStatusName,
  type TvDetails,
} from '../../api/seerr'

/** What a row (or a season) says: one mark and one line. `none` = not requested. */
export type RowStatus = 'none' | 'waiting' | 'approved' | 'partly' | 'library' | 'gone' | 'declined' | 'failed'

/** The one button of a row, or none. */
export type RowAction = 'request' | 'chooseSeasons' | 'requestMore' | 'cancel' | 'play' | null

export interface RowState {
  status: RowStatus
  action: RowAction
  /** Who asked, for the status's second line. */
  by: 'you' | 'other' | null
  /** When the person asked (ISO), when `by` is 'you'. */
  askedAt: string | null
  /** The person's own request still waiting for approval: "Cancel request" deletes it. */
  cancelId: number | null
  /** Seasons already in the library (the second line of "Partly available"). */
  seasonsInLibrary: number[]
}

const state = (status: RowStatus, action: RowAction, extra: Partial<RowState> = {}): RowState => ({
  status,
  action,
  by: null,
  askedAt: null,
  cancelId: null,
  seasonsInLibrary: [],
  ...extra,
})

const time = (r: MediaRequest) => (r.createdAt ? Date.parse(r.createdAt) || 0 : 0)

/** The person's own requests, newest first. */
export function ownRequests(requests: readonly MediaRequest[] | null | undefined, userId: number | null | undefined): MediaRequest[] {
  if (userId == null) return []
  return (requests ?? []).filter((r) => r.requestedBy?.id === userId).sort((a, b) => time(b) - time(a) || b.id - a.id)
}

const isStatus = (r: MediaRequest, s: RequestStatusName) => requestStatusFrom(r.status) === s

export interface TitleFacts {
  /** `mediaInfo.status` of the title (the normal, not the 4K, copy). */
  availability: Availability
  /** Requests known for the title: Seerr's own list on the details, or the person's own requests. */
  requests: readonly MediaRequest[]
  userId: number | null
  /** The title has a Jellyfin item to play. */
  playable: boolean
}

interface Common {
  pending: MediaRequest | undefined
  approved: MediaRequest | undefined
  latest: MediaRequest | undefined
}

function common(f: TitleFacts): Common {
  const own = ownRequests(f.requests, f.userId)
  return { pending: own.find((r) => isStatus(r, 'PENDING')), approved: own.find((r) => isStatus(r, 'APPROVED')), latest: own[0] }
}

/**
 * A title Seerr (or the Jellyfin check, see api/seerr/libraryCheck) calls Deleted keeps that status while it is asked
 * for again, so someone else's request still waiting or approved is read from the requests themselves.
 */
const othersActive = (f: TitleFacts): RowState | null => {
  const others = f.requests.filter((r) => r.requestedBy?.id == null || r.requestedBy.id !== f.userId)
  if (others.some((r) => isStatus(r, 'APPROVED'))) return state('approved', null, { by: 'other' })
  if (others.some((r) => isStatus(r, 'PENDING'))) return state('waiting', null, { by: 'other' })
  return null
}

const mine = (r: MediaRequest): Partial<RowState> => ({ by: 'you', askedAt: r.createdAt ?? null })

/**
 * A film's row. In order: in the library (Play); the person's own request waiting (Cancel request); approved or on
 * its way; waiting for someone else's approval; refused by the service (blocklisted) or the person's last request
 * declined or failed (no button); otherwise Request.
 */
export function filmRowState(f: TitleFacts): RowState {
  const { pending, approved, latest } = common(f)
  const a = f.availability
  if (a === 'AVAILABLE') return state('library', f.playable ? 'play' : null)
  if (pending) return state('waiting', 'cancel', { ...mine(pending), cancelId: pending.id })
  if (a === 'PROCESSING' || approved) return state('approved', null, approved ? mine(approved) : { by: 'other' })
  if (a === 'PENDING') return state('waiting', null, { by: 'other' })
  if (a === 'PARTIALLY_AVAILABLE') return state('partly', f.playable ? 'play' : null)
  if (a === 'BLOCKLISTED') return state('declined', null)
  // gone from the library: it can be asked for again (Seerr accepts a new request once the earlier one is completed)
  if (a === 'DELETED') return othersActive(f) ?? state('gone', 'request')
  if (latest && isStatus(latest, 'DECLINED')) return state('declined', null, mine(latest))
  if (latest && isStatus(latest, 'FAILURE')) return state('failed', null, mine(latest))
  return state('none', 'request')
}

/** One season of the seasons dialog. */
export interface SeasonRow {
  n: number
  episodes: number | null
  status: RowStatus
  /** Already in the library, partly there, requested or approved (or refused for good): not requestable. */
  locked: boolean
}

/** A locked season is drawn ticked unless it is refused (blocklisted). */
export const seasonTicked = (s: SeasonRow) => s.locked && s.status !== 'declined'

/**
 * The seasons of a show for the dialog (season 0, the specials, is left out, as Seerr's own request form does).
 * Availability comes from Seerr's season list; a request that names a season decides "waiting" or "approved".
 * Declined and failed seasons can be asked for again.
 */
export function seasonRows(tv: TvDetails, is4k: boolean): SeasonRow[] {
  const info = tv.mediaInfo
  const requests = (info?.requests ?? []).filter((r) => !!r.is4k === is4k)
  return (tv.seasons ?? [])
    .filter((s): s is typeof s & { seasonNumber: number } => s.seasonNumber != null && s.seasonNumber > 0)
    .sort((a, b) => a.seasonNumber - b.seasonNumber)
    .map((s) => {
      const n = s.seasonNumber
      const known = info?.seasons?.find((x) => x.seasonNumber === n)
      const avail = availabilityFrom(is4k ? (known?.status4k ?? s.status4k) : (known?.status ?? s.status))
      const asked = new Set<RequestStatusName>()
      for (const r of requests)
        for (const rs of r.seasons ?? []) if (rs.seasonNumber === n) asked.add(requestStatusFrom(rs.status ?? r.status))
      const row = (status: RowStatus, locked: boolean): SeasonRow => ({ n, episodes: s.episodeCount ?? null, status, locked })
      if (avail === 'AVAILABLE') return row('library', true)
      if (avail === 'PARTIALLY_AVAILABLE') return row('partly', true)
      if (asked.has('PENDING')) return row('waiting', true)
      if (asked.has('APPROVED') || avail === 'PROCESSING') return row('approved', true)
      if (avail === 'PENDING') return row('waiting', true)
      if (avail === 'BLOCKLISTED') return row('declined', true)
      if (avail === 'DELETED') return row('gone', false)
      if (asked.has('DECLINED')) return row('declined', false)
      if (asked.has('FAILURE')) return row('failed', false)
      return row('none', false)
    })
}

/** Seasons that can be ticked and sent. */
export const requestableSeasons = (rows: readonly SeasonRow[]): number[] => rows.filter((r) => !r.locked).map((r) => r.n)

/** "All seasons": on when every requestable season is ticked (also when none is left), a dash when only some are. */
export function allSeasonsState(rows: readonly SeasonRow[], selected: ReadonlySet<number>): 'on' | 'off' | 'mixed' {
  const open = requestableSeasons(rows)
  if (open.length === 0) return 'on'
  const n = open.filter((x) => selected.has(x)).length
  return n === 0 ? 'off' : n === open.length ? 'on' : 'mixed'
}

/** Pressing "All seasons": ticks every requestable season, or clears them when all were ticked. */
export function toggleAllSeasons(rows: readonly SeasonRow[], selected: ReadonlySet<number>): Set<number> {
  return allSeasonsState(rows, selected) === 'on' ? new Set() : new Set(requestableSeasons(rows))
}

/** Pressing one season: locked seasons do not change. */
export function toggleSeasonRow(rows: readonly SeasonRow[], n: number, selected: ReadonlySet<number>): Set<number> {
  const next = new Set(selected)
  const row = rows.find((r) => r.n === n)
  if (!row || row.locked) return next
  if (next.has(n)) next.delete(n)
  else next.add(n)
  return next
}

/**
 * What is ticked when the dialog opens: the asked-for seasons that can still be requested (the Calendar passes the
 * episode's season), or every requestable season when the service takes whole shows only.
 */
export function initialSeasons(rows: readonly SeasonRow[], preselect: readonly number[] = [], partialAllowed = true): Set<number> {
  const open = requestableSeasons(rows)
  if (!partialAllowed) return new Set(open)
  return new Set(preselect.filter((n) => open.includes(n)))
}

/**
 * A show's row. `seasons` is null until the show's details have loaded (the button that depends on them waits).
 * In order: all in the library (Play); partly there (Request more seasons while any season is left, else Play);
 * the person's own request waiting (Cancel request); approved; waiting for someone else; refused; the person's last
 * request declined or failed; otherwise Choose seasons. An approved or waiting show with seasons left offers
 * Request more seasons.
 */
export function showRowState(f: TitleFacts & { seasons: readonly SeasonRow[] | null }): RowState {
  const { pending, approved, latest } = common(f)
  const a = f.availability
  const more = f.seasons != null && requestableSeasons(f.seasons).length > 0
  const inLibrary = (f.seasons ?? []).filter((s) => s.status === 'library').map((s) => s.n)
  if (a === 'AVAILABLE') return state('library', f.playable ? 'play' : null)
  if (a === 'PARTIALLY_AVAILABLE')
    return state('partly', more ? 'requestMore' : f.playable ? 'play' : null, { seasonsInLibrary: inLibrary })
  if (pending) return state('waiting', 'cancel', { ...mine(pending), cancelId: pending.id })
  if (a === 'PROCESSING' || approved)
    return state('approved', more ? 'requestMore' : null, approved ? mine(approved) : { by: 'other' })
  if (a === 'PENDING') return state('waiting', more ? 'requestMore' : null, { by: 'other' })
  if (a === 'BLOCKLISTED') return state('declined', null)
  if (a === 'DELETED') return othersActive(f) ?? state('gone', 'chooseSeasons')
  if (latest && isStatus(latest, 'DECLINED')) return state('declined', null, mine(latest))
  if (latest && isStatus(latest, 'FAILURE')) return state('failed', null, mine(latest))
  return state('none', 'chooseSeasons')
}

/**
 * A row of "Your requests": the request's own status first (waiting: Cancel request), then what became of the title.
 * A show request speaks for its own seasons: complete, in the library; otherwise on its way, even when other seasons
 * of the show are already there ("Partly available" is for a request that names no season).
 */
export function requestRowState(request: MediaRequest, userId: number | null, playable: boolean, askedAgain = false): RowState {
  const rs = requestStatusFrom(request.status)
  const media: MediaInfo | undefined = request.media
  const a = availabilityFrom(request.is4k ? media?.status4k : media?.status)
  const own = userId != null && request.requestedBy?.id === userId
  const asked: Partial<RowState> = { by: own ? 'you' : 'other', askedAt: request.createdAt ?? null }
  if (rs === 'PENDING') return state('waiting', own ? 'cancel' : null, { ...asked, cancelId: own ? request.id : null })
  if (rs === 'DECLINED') return state('declined', null, asked)
  if (rs === 'FAILURE') return state('failed', null, asked)
  const seasons = request.seasons ?? []
  const named = request.type === 'tv' && seasons.length > 0
  const seasonsDone = named && seasons.every((s) => s.status === RequestStatus.COMPLETED)
  // arrived once, but no longer in the library: Request again, unless a newer request for it is already on its way
  if (a === 'DELETED' && (rs === 'COMPLETED' || seasonsDone))
    return state('gone', askedAgain ? null : request.type === 'tv' ? 'chooseSeasons' : 'request', asked)
  if (rs === 'COMPLETED' || a === 'AVAILABLE' || seasonsDone) return state('library', playable ? 'play' : null, asked)
  if (a === 'PARTIALLY_AVAILABLE' && !named) return state('partly', playable ? 'play' : null, asked)
  return state('approved', null, asked)
}

/** Seasons named by a show request, in order. */
export const requestSeasonNumbers = (request: MediaRequest): number[] =>
  [...new Set((request.seasons ?? []).map((s) => s.seasonNumber).filter((n): n is number => n != null && n > 0))].sort((a, b) => a - b)

/** Seasons of a show that count toward "4 seasons" (the specials do not). */
export const seasonCount = (tv: TvDetails | null | undefined): number | null =>
  tv?.seasons ? tv.seasons.filter((s) => s.seasonNumber != null && s.seasonNumber > 0).length : null
