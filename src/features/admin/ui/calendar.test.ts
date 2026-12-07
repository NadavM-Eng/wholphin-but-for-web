import { describe, expect, it } from 'vitest'
import { addMonths, dayKey, daysBetween, monthWeeks, parseDayKey } from './calendar'

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime()

describe('calendar', () => {
  it('day keys go both ways and reject what is not a date', () => {
    expect(dayKey(day(2026, 12, 2))).toBe('2026-12-02')
    expect(parseDayKey('2026-12-02')).toBe(day(2026, 12, 2))
    expect(parseDayKey('2026-02-30')).toBeNull()
    expect(parseDayKey('soon')).toBeNull()
  })
  it('a month in weeks from Monday (December 2026 starts on a Tuesday)', () => {
    const weeks = monthWeeks(day(2026, 12, 15))
    expect(weeks[0]![0]).toBeNull()
    expect(weeks[0]![1]).toBe(day(2026, 12, 1))
    expect(weeks.flat().filter((d) => d != null)).toHaveLength(31)
    for (const w of weeks) expect(w).toHaveLength(7)
  })
  it('months and day counts', () => {
    expect(addMonths(day(2026, 12, 15), -1)).toBe(day(2026, 11, 1))
    expect(daysBetween(day(2026, 11, 10), day(2026, 12, 2))).toBe(23)
    expect(daysBetween(day(2026, 12, 2), day(2026, 12, 2))).toBe(1)
  })
})
