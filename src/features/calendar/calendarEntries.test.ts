// Filters (AND / OR / NOT, unmonitored, My requests), collapsing episodes, trimming to the shown days and grouping per local day.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { dayKey, viewRange } from './calendarDates'
import { buildEntries, collapseEpisodes, groupByDay, passesFilters, requestKey, splitOverflow, toEntry } from './calendarEntries'
import { calendarFixture } from './fixtures'
import type { CalendarEntry, CalendarEvent, CalendarFilter, FilterState } from './types'

beforeAll(() => {
  vi.stubEnv('TZ', 'Asia/Jerusalem')
})
afterAll(() => {
  vi.unstubAllEnvs()
})

const base = new Date(2026, 10, 23)
const events = () => calendarFixture(base).events
const f = (chips: CalendarFilter[] = [], over: Partial<FilterState> = {}): FilterState => ({
  chips,
  mode: 'any',
  not: false,
  showUnmonitored: false,
  ...over,
})
const titles = (list: readonly { event: CalendarEvent }[]) => list.map((e) => e.event.title)
const week = () => viewRange('week', base, 1)

describe('filters', () => {
  const ids = (filters: FilterState, ctx = {}) => events().filter((e) => passesFilters(e, filters, ctx)).map((e) => e.id)

  it('hides unmonitored unless asked, and shows everything else with no chip on', () => {
    expect(ids(f())).not.toContain('402')
    expect(ids(f([], { showUnmonitored: true }))).toContain('402')
    expect(ids(f()).length).toBe(events().length - 1)
  })
  it('ORs the chips by default', () => {
    expect(ids(f(['cinema', 'physical']))).toEqual(['302-CinemaRelease', '303-PhysicalRelease'])
  })
  it('ANDs them in "all" mode', () => {
    expect(ids(f(['episode', 'available'], { mode: 'all' }))).toEqual(['101', '102', '201'])
  })
  it('inverts with NOT, and ignores NOT with no chip on', () => {
    expect(ids(f(['episode'], { not: true }))).toEqual(['301-DigitalRelease', '302-CinemaRelease', '303-PhysicalRelease'])
    expect(ids(f([], { not: true })).length).toBe(events().length - 1)
  })
  it('matches My requests on tv:/movie: + TMDb id', () => {
    const requested = new Set(['tv:7012', 'movie:8302'])
    expect(ids(f(['requested']), { requested })).toEqual(['201', '302-CinemaRelease'])
    // unknown requests match nothing
    expect(ids(f(['requested']))).toEqual([])
    // the admin's "only requested" applies on top of the chips
    expect(ids(f(['episode']), { requested, forceRequested: true })).toEqual(['201'])
  })
  it('builds request keys', () => {
    expect(requestKey({ type: 'Series', tmdbId: 5 })).toBe('tv:5')
    expect(requestKey({ type: 'Movie', tmdbId: 5 })).toBe('movie:5')
    expect(requestKey({ type: 'Movie', tmdbId: null })).toBeNull()
  })
})

describe('collapse episodes', () => {
  const entries = () => events().map(toEntry).filter((e): e is CalendarEntry => !!e)

  it('joins episodes of one season on one day into S01E01–E04', () => {
    const out = collapseEpisodes(entries())
    const group = out.find((e) => e.collapsed)!
    expect(group.key).toBe(`group:s11:1:${dayKey(base)}`)
    expect(group.events.map((e) => e.id)).toEqual(['101', '102', '103', '104'])
    expect([group.season, group.episodeFrom, group.episodeTo]).toEqual([1, 1, 4])
    // only two of the four have their file
    expect(group.available).toBe(false)
    expect(out.filter((e) => e.event.title === 'The Lantern Keepers')).toHaveLength(1)
  })
  it('leaves single episodes, other seasons and other days alone', () => {
    const list = entries()
    const moved = list.map((e) => (e.event.id === '104' ? { ...e, day: '2026-11-24' } : e.event.id === '103' ? { ...e, season: 2 } : e))
    const out = collapseEpisodes(moved)
    expect(out.find((e) => e.collapsed)?.events.map((e) => e.id)).toEqual(['101', '102'])
    expect(out.filter((e) => e.event.title === 'The Lantern Keepers')).toHaveLength(3)
  })
  it('is optional', () => {
    const out = buildEntries(events(), week(), { filters: f(), collapse: false })
    expect(out.some((e) => e.collapsed)).toBe(false)
    expect(out.filter((e) => e.event.title === 'The Lantern Keepers')).toHaveLength(4)
  })
})

describe('building and grouping', () => {
  it('sorts all-day entries first, then by time, Hebrew and English titles side by side', () => {
    const day0 = buildEntries(events(), viewRange('day', base, 1), { filters: f(), collapse: true })
    expect(titles(day0)).toEqual(['Paper Lighthouse', 'The Lantern Keepers', 'הגשר הארוך', 'Orbit of Small Things'])
    expect(day0[0].allDay).toBe(true)
  })
  it('trims to the shown days (the fetch range is wider)', () => {
    const day1 = buildEntries(events(), viewRange('day', new Date(2026, 10, 24), 1), { filters: f(), collapse: true })
    expect(titles(day1)).toEqual(['שעון החול'])
    expect(day1[0].finale).toBe('season')
  })
  it('groups per local day, with or without the empty days', () => {
    const entries = buildEntries(events(), week(), { filters: f(), collapse: true })
    const full = groupByDay(entries, week(), true)
    expect(full).toHaveLength(7)
    expect(full.map((d) => d.entries.length)).toEqual([4, 1, 1, 1, 0, 0, 0])
    const agenda = groupByDay(entries, week(), false)
    expect(agenda.map((d) => d.day)).toEqual(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'])
  })
  it('handles a busy day: at most four lines, then "N more" for the rest (spec)', () => {
    const many = Array.from({ length: 30 }, (_, i) => i)
    expect(splitOverflow(many, 4)).toEqual({ shown: [0, 1, 2, 3], more: 26 })
    expect(splitOverflow(many.slice(0, 4), 4)).toEqual({ shown: [0, 1, 2, 3], more: 0 })
    expect(splitOverflow(many.slice(0, 6), 4).more).toBe(2)
    expect(splitOverflow(many.slice(0, 5), 4).more).toBe(1)
  })
  it('keeps a film on its day west of UTC', () => {
    const film = calendarFixture(base).events.find((e) => e.id === '302-CinemaRelease')!
    expect(film.releaseDate).toBe('2026-11-25T00:00:00.0000000Z')
    vi.stubEnv('TZ', 'America/Los_Angeles')
    try {
      expect(toEntry(film)!.day).toBe('2026-11-25')
    } finally {
      vi.stubEnv('TZ', 'Asia/Jerusalem')
    }
  })
})
