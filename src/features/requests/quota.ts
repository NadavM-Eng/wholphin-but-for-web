// The quota line of the Request content page: shown only when Seerr sets limits; how many films and seasons are left, or that the limit is used up.
import type { SeerrQuota, SeerrQuotaPart } from '../../api/seerr'

export type QuotaView =
  | { kind: 'none' }
  | { kind: 'left'; films: number | null; seasons: number | null; days: number }
  | { kind: 'usedUp'; days: number }

const limited = (p: SeerrQuotaPart | undefined): p is SeerrQuotaPart => !!p && (p.limit ?? 0) > 0

const left = (p: SeerrQuotaPart) => Math.max(0, p.remaining ?? (p.limit ?? 0) - (p.used ?? 0))

const usedUp = (p: SeerrQuotaPart) => !!p.restricted || left(p) <= 0

/** Seerr's default window is 7 days ("this week"). */
const DEFAULT_DAYS = 7

/** What the quota line says; `none` when the service sets no limit (the line is hidden). */
export function quotaView(q: SeerrQuota | null | undefined): QuotaView {
  const movie = limited(q?.movie) ? q!.movie! : null
  const tv = limited(q?.tv) ? q!.tv! : null
  if (!movie && !tv) return { kind: 'none' }
  const days = (movie ?? tv)!.days || DEFAULT_DAYS
  if ([movie, tv].every((p) => p == null || usedUp(p))) return { kind: 'usedUp', days }
  return { kind: 'left', films: movie ? left(movie) : null, seasons: tv ? left(tv) : null, days }
}

/** The limit of one kind is reached: its Request buttons are disabled. */
export function quotaBlocks(q: SeerrQuota | null | undefined, kind: 'movie' | 'tv'): boolean {
  const p = q?.[kind]
  return limited(p) && usedUp(p)
}

/** Days of one kind's window (for the "used up" bubble of its buttons). */
export const quotaDays = (q: SeerrQuota | null | undefined, kind: 'movie' | 'tv'): number => q?.[kind]?.days || DEFAULT_DAYS

type T = (key: string, opts?: Record<string, unknown>) => string

/** "Your weekly limit is used up…" for a window of `days`. */
export const usedUpText = (t: T, days: number): string =>
  days === DEFAULT_DAYS ? t('web_request_quota_used') : t('web_request_quota_used_days', { days })

/**
 * The sentence of the quota line, or null when it is hidden. The counts are phrases of their own ("3 more films",
 * "עוד סרט אחד"), so each one takes its own plural.
 */
export function quotaText(view: QuotaView, t: T): string | null {
  if (view.kind === 'none') return null
  if (view.kind === 'usedUp') return usedUpText(t, view.days)
  const films = view.films != null ? t('web_request_quota_films_n', { count: view.films }) : null
  const seasons = view.seasons != null ? t('web_request_quota_seasons_n', { count: view.seasons }) : null
  const week = view.days === DEFAULT_DAYS
  if (films && seasons) return week ? t('web_request_quota', { films, seasons }) : t('web_request_quota_days', { films, seasons, days: view.days })
  const what = films ?? seasons
  return week ? t('web_request_quota_one', { what }) : t('web_request_quota_one_days', { what, days: view.days })
}
