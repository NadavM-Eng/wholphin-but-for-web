// Locale formatting of the calendar through Intl in the app's language: day headings, "Today", period titles, times, weekday names and episode codes.
import { dayKey, fromDayKey, type DayRange, type Weekday } from './calendarDates'
import type { CalendarView } from './types'

/** Left-to-right isolate: keeps a code such as `S01E01–E04` or a clock time in order inside right-to-left text. */
export const ltr = (s: string): string => `⁦${s}⁩`

const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n))

/** `S01E06`, or `S01E01–E04` for a collapsed run. Not translated: it is a code (the TV app writes it the same way). */
export function episodeCode(season: number | null, from: number | null, to: number | null): string | null {
  if (season == null || from == null) return null
  const last = to != null && to !== from ? `–E${pad2(to)}` : ''
  return `S${pad2(season)}E${pad2(from)}${last}`
}

/** First letter upper case in the locale (English "today" becomes "Today"; Hebrew has no case and is unchanged). */
function capitalize(s: string, locale: string): string {
  return s ? s.charAt(0).toLocaleUpperCase(locale) + s.slice(1) : s
}

/**
 * "Today", "Tomorrow" or "Yesterday" in the locale (Intl.RelativeTimeFormat, `numeric: 'auto'`), or null for any
 * other day.
 */
export function relativeDayName(day: string, today: Date, locale: string): string | null {
  const a = fromDayKey(day)
  const b = fromDayKey(dayKey(today))
  // Rounded: across a DST change two midnights are 23 or 25 hours apart.
  const diff = Math.round((a.getTime() - b.getTime()) / 86_400_000)
  if (diff < -1 || diff > 1) return null
  return capitalize(new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(diff, 'day'), locale)
}

/** A day heading: "Monday, 23 November" (no year inside the current year). */
export function formatDayHeading(day: string, locale: string, today: Date = new Date()): string {
  const d = fromDayKey(day)
  const sameYear = d.getFullYear() === today.getFullYear()
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: sameYear ? undefined : 'numeric',
  }).format(d)
}

/** True when the locale's own clock is 24-hour. */
export function uses24h(locale: string): boolean {
  const cycle = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions().hourCycle
  return cycle === 'h23' || cycle === 'h24'
}

/** A time of day in the locale's own clock: "21:00" / "08:00" in Hebrew (two-digit hours, spec), "9:00 PM" in US English. */
export function formatTime(at: number, locale: string): string {
  const opts: Intl.DateTimeFormatOptions = uses24h(locale)
    ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
    : { hour: 'numeric', minute: '2-digit' }
  return new Intl.DateTimeFormat(locale, opts).format(new Date(at))
}

/**
 * The page title (boards C3-A): "December 2026", "Dec 7 – 13, 2026", "Monday, December 7" (the year only outside the
 * current one) and "Dec 7 – Jan 5" (two short dates joined by an en dash). `short` (phones): the Day title is the
 * short date, "Tue, Dec 8" / "יום ג׳, 8 בדצמ׳", so it never ends in an ellipsis (spec "Phone title").
 */
export function formatPeriodTitle(view: CalendarView, range: DayRange, locale: string, today: Date = new Date(), short = false): string {
  switch (view) {
    case 'day':
      return new Intl.DateTimeFormat(locale, {
        weekday: short ? 'short' : 'long',
        day: 'numeric',
        month: short ? 'short' : 'long',
        year: range.start.getFullYear() === today.getFullYear() ? undefined : 'numeric',
      }).format(range.start)
    case 'month':
      return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(range.start)
    case 'week':
      return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).formatRange(range.start, range.end)
    case 'agenda': {
      const f = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })
      return `${f.format(range.start)} \u2013 ${f.format(range.end)}`
    }
  }
}

/** The month's name alone ("January", "ינואר"), for "Nothing scheduled in January". */
export function formatMonthName(d: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long' }).format(d)
}

/** The weekday's short name ("Mon", "ב׳") for a day key. */
export function formatWeekdayShort(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(fromDayKey(day))
}

/** The day of month as the locale writes it. */
export function formatDayNumber(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric' }).format(fromDayKey(day))
}

/** A full date with its time: "Monday, December 7 · 4:00 PM"; all-day releases get the date only. */
export function formatWhen(at: number, allDay: boolean, locale: string): string {
  const date = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(at))
  return allDay ? date : `${date} \u00b7 ${formatTime(at, locale)}`
}

/** The bubble's short date: "Wed, Dec 9". */
export function formatShortDate(at: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(at))
}

/** "4 hours ago" / "in 3 days" through Intl.RelativeTimeFormat, in the largest whole unit. */
export function formatRelative(at: number, now: number, locale: string): string {
  const diff = at - now
  const abs = Math.abs(diff)
  const f = new Intl.RelativeTimeFormat(locale, { numeric: 'always' })
  if (abs < 3_600_000) return f.format(Math.round(diff / 60_000), 'minute')
  if (abs < 86_400_000) return f.format(Math.round(diff / 3_600_000), 'hour')
  return f.format(Math.round(diff / 86_400_000), 'day')
}

/** The Hebrew narrow weekdays with a geresh (spec), when a browser returns bare letters. */
const HE_NARROW = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳']

/** The seven weekday names in display order, starting at `weekStart`. */
export function weekdayNames(weekStart: Weekday, locale: string, width: 'long' | 'short' | 'narrow' = 'short'): string[] {
  const f = new Intl.DateTimeFormat(locale, { weekday: width })
  // 2023-01-01 was a Sunday
  return Array.from({ length: 7 }, (_, i) => {
    const wd = (weekStart + i) % 7
    const name = f.format(new Date(2023, 0, 1 + wd))
    if (width === 'narrow' && locale.split('-')[0] === 'he' && !name.includes('׳')) return HE_NARROW[wd]
    if (width === 'long' && locale.split('-')[0] === 'he') return name.replace(/^יום\s+/, '')
    return name
  })
}
