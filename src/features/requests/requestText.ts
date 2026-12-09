// The Request content page's own wording: "Film · 2025", "Show · 2026 · 4 seasons", "Show · Season 2", the request date and the status's second line; years, numbers and codes are left-to-right isolates.
import type { RowState } from './requestStatus'

type T = (key: string, opts?: Record<string, unknown>) => string

/** A left-to-right isolate (U+2066 … U+2069): a year or a number keeps its order inside a Hebrew line. */
export const ltr = (s: string | number): string => `⁦${s}⁩`

/** A first-strong isolate (U+2068 … U+2069): typed words in either script inside our own sentence. */
export const isolate = (s: string): string => `⁨${s}⁩`

/** "Film · 2025" (or "Film" without a date). */
export function filmLine(t: T, year: number | null): string {
  return year != null ? t('web_request_film_year', { year: ltr(year) }) : t('web_request_film_plain')
}

/** "Show · 2026 · 4 seasons", "Show · 2026" while the count is unknown, or "Show". */
export function showLine(t: T, year: number | null, seasons: number | null): string {
  if (year == null) return t('web_request_show_plain')
  if (seasons == null || seasons <= 0) return t('web_request_show_year', { year: ltr(year) })
  return t('web_request_show_seasons', { year: ltr(year), count: seasons })
}

/** "Season 1, 2" as one isolate. */
const list = (ns: readonly number[]) => ltr(ns.join(', '))

/** "Show · Season 2" / "Show · Seasons 1, 2" for a request; "Show" when it names none. */
export function requestedSeasonsLine(t: T, seasons: readonly number[]): string {
  if (seasons.length === 0) return t('web_request_show_plain')
  if (seasons.length === 1) return t('web_request_show_season', { n: ltr(seasons[0]) })
  return t('web_request_show_season_list', { list: list(seasons) })
}

/** "Season 1 in your library" / "Seasons 1, 2 in your library". */
export function inLibraryLine(t: T, seasons: readonly number[]): string | null {
  if (seasons.length === 0) return null
  if (seasons.length === 1) return t('web_request_season_in_library', { n: ltr(seasons[0]) })
  return t('web_request_seasons_in_library', { list: list(seasons) })
}

/**
 * The date of a request: "Dec 6" in English, "6 בדצמבר" in Hebrew (the short Hebrew month is an abbreviation with a
 * geresh), with the year when it is not this year.
 */
export function formatRequestDate(iso: string | null | undefined, locale: string, now: Date = new Date()): string | null {
  const ms = iso ? Date.parse(iso) : NaN
  if (!Number.isFinite(ms)) return null
  const d = new Date(ms)
  const he = locale.split('-')[0].toLowerCase() === 'he'
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: he ? 'long' : 'short' }
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric'
  try {
    return new Intl.DateTimeFormat(locale, opts).format(d)
  } catch {
    return new Intl.DateTimeFormat('en', opts).format(d)
  }
}

const JUST_NOW_MS = 60_000

/** The status's second line: who asked and when, why it was declined, or which seasons are in the library. */
export function statusSubLine(t: T, row: RowState, locale: string, now: number = Date.now()): string | null {
  switch (row.status) {
    case 'waiting':
    case 'approved':
      if (row.by === 'other') return t('web_request_by_other')
      if (row.by === 'you' && row.askedAt) {
        const at = Date.parse(row.askedAt)
        if (Number.isFinite(at) && now - at < JUST_NOW_MS) return t('web_request_asked_just_now')
        const date = formatRequestDate(row.askedAt, locale, new Date(now))
        return date ? t('web_request_by_you_on', { date }) : null
      }
      return null
    case 'declined':
      return t('web_request_declined_reason')
    case 'partly':
      return inLibraryLine(t, row.seasonsInLibrary)
    default:
      return null
  }
}

/** The status's own words. */
export const STATUS_KEY = {
  waiting: 'web_request_status_waiting',
  approved: 'web_request_status_approved',
  partly: 'web_request_status_partly',
  library: 'web_request_status_in_library',
  gone: 'web_request_status_gone',
  declined: 'web_request_status_declined',
  failed: 'web_request_status_failed',
} as const
