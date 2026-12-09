// End marks (late, requested, play, group), the release counts of the filter panel, and the D/W/M/A/T keys.
import { describe, expect, it } from 'vitest'
import { viewRange } from './calendarDates'
import { countReleases, endMark, isLate, toEntry } from './calendarEntries'
import { shortcutFor } from './calendarShortcuts'
import { calendarMonthFixture } from './fixtures'
import type { CalendarEvent, FilterState } from './types'

const ep = (over: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: '1',
  source: 'Sonarr',
  type: 'Series',
  title: 'Invented Show',
  releaseDate: '2026-12-05T19:00:00Z',
  releaseType: 'Episode',
  hasFile: false,
  seasonNumber: 1,
  episodeNumber: 1,
  tmdbId: 9,
  ...over,
})
const f = (over: Partial<FilterState> = {}): FilterState => ({ chips: [], mode: 'any', not: false, showUnmonitored: false, ...over })
const now = Date.parse('2026-12-07T19:00:00Z')

describe('end marks', () => {
  it('calls an episode late 24 h after it aired without its file', () => {
    expect(isLate(toEntry(ep())!, now)).toBe(true)
    expect(isLate(toEntry(ep({ releaseDate: '2026-12-06T20:00:00Z' }))!, now)).toBe(false)
    expect(isLate(toEntry(ep({ hasFile: true }))!, now)).toBe(false)
    // films are never late
    expect(isLate(toEntry(ep({ type: 'Movie', releaseType: 'CinemaRelease', releaseDate: '2026-11-01T00:00:00Z' }))!, now)).toBe(false)
  })
  it('shows one mark: play over late over requested', () => {
    const requested = new Set(['tv:9'])
    expect(endMark(toEntry(ep({ hasFile: true }))!, now, requested)).toBe('play')
    expect(endMark(toEntry(ep())!, now, requested)).toBe('late')
    expect(endMark(toEntry(ep({ releaseDate: '2026-12-09T19:00:00Z' }))!, now, requested)).toBe('requested')
    expect(endMark(toEntry(ep({ releaseDate: '2026-12-09T19:00:00Z' }))!, now, undefined)).toBeNull()
  })
})

describe('counts', () => {
  it('counts releases in the period, all and filtered ("21 of 34")', () => {
    const base = new Date(2026, 11, 7)
    const events = calendarMonthFixture(base).events
    const month = viewRange('month', base, 1)
    const all = countReleases(events, month, f({ showUnmonitored: true }))
    expect(all.shown).toBe(all.total)
    const films = countReleases(events, month, f({ chips: ['cinema', 'digital', 'physical'] }))
    expect(films.shown).toBeLessThan(films.total)
    expect(films.shown).toBe(events.filter((e) => e.type === 'Movie' && e.releaseDate.slice(0, 7) === '2026-12').length)
  })
})

describe('keys', () => {
  it('maps D, W, M, A and T', () => {
    expect(shortcutFor('d')).toBe('day')
    expect(shortcutFor('W')).toBe('week')
    expect(shortcutFor('m')).toBe('month')
    expect(shortcutFor('a')).toBe('agenda')
    expect(shortcutFor('t')).toBe('today')
    expect(shortcutFor('x')).toBeNull()
  })
})
