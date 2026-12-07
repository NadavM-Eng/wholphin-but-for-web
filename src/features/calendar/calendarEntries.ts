// Turns the plugin's events into the page's entries: local time, trimming to the shown days, the filters (AND / OR / NOT, unmonitored), collapsing episodes and grouping per local day.
import { daysBetween, eventTime, inRange, type DayRange } from './calendarDates'
import type { CalendarDay, CalendarEntry, CalendarEvent, CalendarFilter, EntryKind, FilterState } from './types'

/** Kind of release from `releaseType`. */
export function entryKind(e: Pick<CalendarEvent, 'releaseType'>): EntryKind {
  switch (e.releaseType) {
    case 'Episode':
      return 'episode'
    case 'CinemaRelease':
      return 'cinema'
    case 'DigitalRelease':
      return 'digital'
    case 'PhysicalRelease':
      return 'physical'
    case 'Anime':
      return 'anime'
    default:
      return 'other'
  }
}

/** Film releases and anime carry a day only (00:00 UTC); episodes carry a real air instant. */
export function isDayOnly(e: Pick<CalendarEvent, 'releaseType' | 'type'>): boolean {
  return e.releaseType !== 'Episode' || e.type === 'Movie'
}

/** `tv:<tmdbId>` / `movie:<tmdbId>`, the key the "My requests" set is matched on; null without a TMDb id. */
export function requestKey(e: Pick<CalendarEvent, 'type' | 'tmdbId'>): string | null {
  if (e.tmdbId == null || e.tmdbId <= 0) return null
  return `${e.type === 'Series' ? 'tv' : 'movie'}:${e.tmdbId}`
}

const KIND_OF_CHIP: Partial<Record<CalendarFilter, EntryKind>> = {
  episode: 'episode',
  cinema: 'cinema',
  digital: 'digital',
  physical: 'physical',
  anime: 'anime',
}

export interface FilterContext {
  /** The user's own requests as `tv:<id>` / `movie:<id>`; undefined while unknown (the chip then matches nothing). */
  requested?: ReadonlySet<string>
  /** The admin's "only requested items" (`CalendarForceOnlyRequested`): applied on top of the chips. */
  forceRequested?: boolean
}

function chipMatches(chip: CalendarFilter, e: CalendarEvent, ctx: FilterContext): boolean {
  if (chip === 'available') return e.hasFile === true
  if (chip === 'requested') {
    const k = requestKey(e)
    return k != null && !!ctx.requested?.has(k)
  }
  return entryKind(e) === KIND_OF_CHIP[chip]
}

/**
 * The plugin's filter rules, re-implemented. Unmonitored events are dropped unless `showUnmonitored`. With no chip
 * on, everything passes (NOT then has nothing to invert and is ignored). `any` keeps an event matching one chip,
 * `all` one matching every chip; NOT inverts that result.
 */
export function passesFilters(e: CalendarEvent, f: FilterState, ctx: FilterContext = {}): boolean {
  if (!f.showUnmonitored && e.monitored === false) return false
  if (ctx.forceRequested && !chipMatches('requested', e, ctx)) return false
  if (f.chips.length === 0) return true
  const hit = f.mode === 'all' ? f.chips.every((c) => chipMatches(c, e, ctx)) : f.chips.some((c) => chipMatches(c, e, ctx))
  return f.not ? !hit : hit
}

/** One event as an entry; null when its date does not parse. */
export function toEntry(e: CalendarEvent): CalendarEntry | null {
  const time = eventTime(e.releaseDate, isDayOnly(e))
  if (!time) return null
  const kind = entryKind(e)
  const ep = kind === 'episode' ? (e.episodeNumber ?? null) : null
  return {
    key: e.id,
    kind,
    event: e,
    events: [e],
    day: time.day,
    at: time.at,
    allDay: time.allDay,
    showTime: time.showTime,
    available: e.hasFile === true,
    season: kind === 'episode' ? (e.seasonNumber ?? null) : null,
    episodeFrom: ep,
    episodeTo: ep,
    finale: e.finaleType || null,
    collapsed: false,
  }
}

/**
 * All-day entries first, then by time, then season and episode; never by title (spec: mixed scripts must not change
 * the order of a day), so equal times keep the server's order (Array.prototype.sort is stable).
 */
export function compareEntries(a: CalendarEntry, b: CalendarEntry): number {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1
  return a.at - b.at || (a.season ?? 0) - (b.season ?? 0) || (a.episodeFrom ?? 0) - (b.episodeFrom ?? 0)
}

function seriesIdentity(e: CalendarEvent): string {
  if (e.seriesId != null) return `s${e.seriesId}`
  if (e.tvdbId != null) return `t${e.tvdbId}`
  return `n${e.title}`
}

/**
 * "Collapse episodes": episodes of one series and season on the same local day become one entry (S01E01–E04). A
 * single episode stays as it is. Other entries pass unchanged.
 */
export function collapseEpisodes(entries: readonly CalendarEntry[]): CalendarEntry[] {
  const groups = new Map<string, CalendarEntry[]>()
  const out: (CalendarEntry | string)[] = []
  for (const en of entries) {
    if (en.kind !== 'episode' || en.season == null) {
      out.push(en)
      continue
    }
    const k = `group:${seriesIdentity(en.event)}:${en.season}:${en.day}`
    const g = groups.get(k)
    if (g) g.push(en)
    else {
      groups.set(k, [en])
      out.push(k)
    }
  }
  return out.map((item) => {
    if (typeof item !== 'string') return item
    const g = groups.get(item)!
    if (g.length === 1) return g[0]
    const sorted = [...g].sort((a, b) => (a.episodeFrom ?? 0) - (b.episodeFrom ?? 0) || a.at - b.at)
    const first = sorted.reduce((m, x) => (x.at < m.at ? x : m), sorted[0])
    const nums = sorted.map((x) => x.episodeFrom).filter((n): n is number => n != null)
    return {
      ...first,
      key: item,
      event: sorted[0].event,
      events: sorted.map((x) => x.event),
      at: first.at,
      showTime: first.showTime,
      available: sorted.every((x) => x.available),
      episodeFrom: nums.length ? Math.min(...nums) : null,
      episodeTo: nums.length ? Math.max(...nums) : null,
      finale: sorted[sorted.length - 1].finale,
      collapsed: true,
    }
  })
}

export interface BuildOptions {
  filters: FilterState
  collapse: boolean
  context?: FilterContext
}

/** Events → sorted entries inside `range`: filtered, trimmed to the shown days, collapsed when asked. */
export function buildEntries(events: readonly CalendarEvent[], range: DayRange, opts: BuildOptions): CalendarEntry[] {
  const list: CalendarEntry[] = []
  for (const e of events) {
    if (!passesFilters(e, opts.filters, opts.context)) continue
    const en = toEntry(e)
    if (en && inRange(en.day, range)) list.push(en)
  }
  const done = opts.collapse ? collapseEpisodes(list) : list
  return done.sort(compareEntries)
}

/**
 * Entries per local day across `range`. `includeEmpty` keeps days without entries (Day, Week and Month list every
 * day; Agenda lists only days that have something).
 */
export function groupByDay(entries: readonly CalendarEntry[], range: DayRange, includeEmpty: boolean): CalendarDay[] {
  const byDay = new Map<string, CalendarEntry[]>()
  for (const en of entries) {
    const list = byDay.get(en.day)
    if (list) list.push(en)
    else byDay.set(en.day, [en])
  }
  const out: CalendarDay[] = []
  for (const day of daysBetween(range.start, range.end)) {
    const list = byDay.get(day)
    if (list || includeEmpty) out.push({ day, entries: list ?? [] })
  }
  return out
}

/** A busy day in a month cell: the first `limit` entries, then "N more" for the rest (spec: at most 4 lines). */
export function splitOverflow<T>(entries: readonly T[], limit: number): { shown: T[]; more: number } {
  if (entries.length <= limit) return { shown: [...entries], more: 0 }
  return { shown: entries.slice(0, limit), more: entries.length - limit }
}

/** The episodes of a collapsed group as their own entries ("S01E01 · The Bell"), in episode order. */
export function groupChildren(entry: CalendarEntry): CalendarEntry[] {
  if (!entry.collapsed) return []
  return entry.events.map(toEntry).filter((e): e is CalendarEntry => e != null)
}

// ---- marks ----------------------------------------------------------------------------------------

/** An episode counts as late from 24 hours after it aired while its file is still missing. */
export const LATE_AFTER_MS = 24 * 60 * 60 * 1000

/** Late: an episode (not a group) aired at least 24 h ago without its file. Films are dates of a release, never late. */
export function isLate(entry: Pick<CalendarEntry, 'kind' | 'available' | 'collapsed' | 'at'>, now: number): boolean {
  return entry.kind === 'episode' && !entry.available && !entry.collapsed && now - entry.at >= LATE_AFTER_MS
}

/** The person asked for it in Seerr (any event of the entry). */
export function isRequested(entry: Pick<CalendarEntry, 'events'>, requested: ReadonlySet<string> | undefined): boolean {
  if (!requested) return false
  return entry.events.some((e) => {
    const k = requestKey(e)
    return k != null && requested.has(k)
  })
}

/** The one mark at the end of an entry line: group count, play mark, "Late" or the bell, in that order. */
export type EndMark = 'group' | 'play' | 'late' | 'requested' | null

export function endMark(entry: CalendarEntry, now: number, requested: ReadonlySet<string> | undefined): EndMark {
  if (entry.collapsed) return 'group'
  if (entry.available) return 'play'
  if (isLate(entry, now)) return 'late'
  if (isRequested(entry, requested)) return 'requested'
  return null
}

/** Releases (events, not lines) inside `range`: all of them, and those the filters let through ("21 of 34"). */
export function countReleases(
  events: readonly CalendarEvent[],
  range: DayRange,
  filters: FilterState,
  context: FilterContext = {},
): { shown: number; total: number } {
  let shown = 0
  let total = 0
  for (const e of events) {
    const en = toEntry(e)
    if (!en || !inRange(en.day, range)) continue
    total++
    if (passesFilters(e, filters, context)) shown++
  }
  return { shown, total }
}
