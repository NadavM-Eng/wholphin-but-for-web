// Local-day arithmetic of the calendar: day keys, the first day of the week, the range each view shows and the padded range it fetches.
import type { CalendarView } from './types'

/** 0 = Sunday … 6 = Saturday (as `Date.getDay()`). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

/** Days the Agenda view shows from its anchor day (the plugin's agenda length). */
export const AGENDA_DAYS = 30

/** `YYYY-MM-DD` of the local calendar day of `d`. */
export function dayKey(d: Date): string {
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  const day = d.getDate()
  return `${String(y).padStart(4, '0')}-${m < 10 ? '0' : ''}${m}-${day < 10 ? '0' : ''}${day}`
}

/** Local midnight of a `YYYY-MM-DD` key; Invalid Date when the key does not parse. */
export function fromDayKey(key: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(key)
  if (!m) return new Date(Number.NaN)
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

/** Local midnight of the day of `d`. */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** Last millisecond of the local day of `d`. */
export function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)
}

/** `n` calendar days later at local midnight. Calendar arithmetic, not 24-hour steps, so a DST change never skips or repeats a day. */
export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

/** First day of the month `n` months later (the day of month is not kept, so 31 January + 1 is 1 February). */
export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1)
}

/** Local midnight of the first day of the week that holds `d`. */
export function startOfWeek(d: Date, weekStart: Weekday): Date {
  const back = (d.getDay() - weekStart + 7) % 7
  return addDays(d, -back)
}

/** Every local day from `start` to `end`, both included, as day keys. */
export function daysBetween(start: Date, end: Date): string[] {
  const out: string[] = []
  const last = dayKey(end)
  for (let d = startOfDay(start), i = 0; i < 400; d = addDays(d, 1), i++) {
    const k = dayKey(d)
    out.push(k)
    if (k === last) break
  }
  return out
}

// ---- first day of the week -------------------------------------------------------------------

const DAY_NAMES: Record<string, Weekday> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
}

/** The plugin's `CalendarFirstDayOfWeek` (an English day name) as a weekday, or null when missing or unknown. */
export function weekdayFromName(name: string | null | undefined): Weekday | null {
  if (!name) return null
  return DAY_NAMES[name.trim().toLowerCase()] ?? null
}

// Used when the browser has no Intl week data (Firefox before getWeekInfo). Regions from CLDR's weekData.
const SUNDAY_REGIONS = new Set(['US', 'CA', 'IL', 'JP', 'BR', 'MX', 'IN', 'PH', 'KR', 'TW', 'HK', 'ZA', 'AU', 'SA', 'PT', 'TH', 'ID'])
const SATURDAY_REGIONS = new Set(['AE', 'AF', 'BH', 'DJ', 'DZ', 'EG', 'IQ', 'IR', 'JO', 'KW', 'LY', 'OM', 'QA', 'SD', 'SY'])
/** Language-only tags: the region a speaker most likely has. */
const LANGUAGE_REGION: Record<string, string> = { en: 'US', he: 'IL', iw: 'IL', ja: 'JP', ko: 'KR', pt: 'BR', ar: 'EG', fa: 'IR', zh: 'CN', hi: 'IN', th: 'TH', id: 'ID' }

interface WeekInfo {
  firstDay?: number
}
type LocaleWithWeek = Intl.Locale & { getWeekInfo?: () => WeekInfo; weekInfo?: WeekInfo }

/** The locale's own first day of the week: Intl's week data when the browser has it, else a CLDR-based table. Hebrew: Sunday. */
export function localeWeekStart(locale: string | null | undefined): Weekday {
  const tag = locale || 'en'
  try {
    const loc = new Intl.Locale(tag).maximize() as LocaleWithWeek
    const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo
    const first = info?.firstDay
    // Intl: 1 = Monday … 7 = Sunday
    if (typeof first === 'number' && first >= 1 && first <= 7) return (first % 7) as Weekday
  } catch {
    // an odd tag: fall through to the table
  }
  const [lang, ...rest] = tag.replace(/_/g, '-').split('-')
  const region = rest.find((p) => /^[A-Za-z]{2}$/.test(p))?.toUpperCase() ?? LANGUAGE_REGION[lang.toLowerCase()] ?? ''
  if (SUNDAY_REGIONS.has(region)) return 0
  if (SATURDAY_REGIONS.has(region)) return 6
  return 1
}

/** The plugin's setting first (the admin's wish for every user), else the locale's own week start. */
export function resolveWeekStart(pluginSetting: string | null | undefined, locale: string | null | undefined): Weekday {
  return weekdayFromName(pluginSetting) ?? localeWeekStart(locale)
}

// ---- ranges ---------------------------------------------------------------------------------

export interface DayRange {
  /** Local midnight of the first day. */
  start: Date
  /** Last millisecond of the last day. */
  end: Date
}

/**
 * The days a view shows around `anchor`. Day: that day. Week: seven days from the week start. Month: the first to the
 * last day of the month. Agenda: `AGENDA_DAYS` days from the anchor.
 */
export function viewRange(view: CalendarView, anchor: Date, weekStart: Weekday): DayRange {
  switch (view) {
    case 'day':
      return { start: startOfDay(anchor), end: endOfDay(anchor) }
    case 'week': {
      const s = startOfWeek(anchor, weekStart)
      return { start: s, end: endOfDay(addDays(s, 6)) }
    }
    case 'month': {
      const s = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
      return { start: s, end: endOfDay(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)) }
    }
    case 'agenda':
      return { start: startOfDay(anchor), end: endOfDay(addDays(anchor, AGENDA_DAYS - 1)) }
  }
}

/** Whole weeks around a month (the rows a month grid draws, leading and trailing days of the neighbours included). */
export function monthGridRange(anchor: Date, weekStart: Weekday): DayRange {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)
  const start = startOfWeek(first, weekStart)
  return { start, end: endOfDay(addDays(startOfWeek(last, weekStart), 6)) }
}

/**
 * The range asked of the server for a view. Day and Week fetch their whole week and Month its whole grid, so moving
 * inside them reuses one cached answer; every range gets one more day on each side, because film days are stamped
 * 00:00 UTC and must be seen from every time zone before they are re-anchored and trimmed to the shown days.
 */
export function fetchRange(view: CalendarView, anchor: Date, weekStart: Weekday): DayRange {
  let r: DayRange
  if (view === 'month') r = monthGridRange(anchor, weekStart)
  else if (view === 'agenda') r = viewRange('agenda', anchor, weekStart)
  else r = viewRange('week', anchor, weekStart)
  return { start: addDays(r.start, -1), end: endOfDay(addDays(r.end, 1)) }
}

/** The anchor after a Previous (-1) or Next (+1) press. Month steps keep the first of the month. */
export function stepAnchor(view: CalendarView, anchor: Date, dir: -1 | 1): Date {
  switch (view) {
    case 'day':
      return addDays(anchor, dir)
    case 'week':
      return addDays(anchor, 7 * dir)
    case 'month':
      return addMonths(anchor, dir)
    case 'agenda':
      return addDays(anchor, AGENDA_DAYS * dir)
  }
}

/** True when `day` (a key) lies inside `range`. */
export function inRange(day: string, range: DayRange): boolean {
  return day >= dayKey(range.start) && day <= dayKey(range.end)
}

// ---- event time --------------------------------------------------------------------------------

export interface EventTime {
  /** Local day key. */
  day: string
  /** Sort instant (ms). */
  at: number
  allDay: boolean
  showTime: boolean
}

/**
 * Where an event sits in local time. Episodes are real instants: their local day and time. Film releases (and anime)
 * are days stamped 00:00 UTC: the date part is read as a local day, so they never move a day west of UTC.
 * Returns null when the date does not parse.
 */
export function eventTime(releaseDate: string, dayOnly: boolean): EventTime | null {
  if (dayOnly) {
    const d = fromDayKey(releaseDate)
    if (Number.isNaN(d.getTime())) return null
    return { day: dayKey(d), at: d.getTime(), allDay: true, showTime: false }
  }
  const d = new Date(releaseDate)
  if (Number.isNaN(d.getTime())) return null
  // The plugin hides the time of an episode at exactly 00:00 local (an air date without a time).
  const midnight = d.getHours() === 0 && d.getMinutes() === 0
  return { day: dayKey(d), at: d.getTime(), allDay: false, showTime: !midnight }
}
