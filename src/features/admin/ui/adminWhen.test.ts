// Tests for the one "when" of the admin lists.
import { describe, expect, it } from 'vitest'
import { adminWhen } from './adminWhen'

const now = new Date(2026, 11, 8, 15, 0).getTime()

describe('adminWhen', () => {
  it('counts minutes and hours under a day', () => {
    expect(adminWhen(now - 20_000, now, 'en')).toBe('Now')
    expect(adminWhen(now - 5 * 60_000, now, 'en')).toBe('5 minutes ago')
    expect(adminWhen(now - 3 * 3_600_000, now, 'en')).toBe('3 hours ago')
  })
  it('says Yesterday with the time, then the date, the year only for another year', () => {
    expect(adminWhen(new Date(2026, 11, 7, 9, 0).getTime(), now, 'en')).toBe('Yesterday 9:00 AM')
    expect(adminWhen(new Date(2026, 11, 4, 9, 0).getTime(), now, 'en')).toBe('Dec 4')
    expect(adminWhen(new Date(2025, 10, 21, 9, 0).getTime(), now, 'en')).toBe('Nov 21, 2025')
  })
  it('has a dash for an unknown time', () => {
    expect(adminWhen(0, now, 'en')).toBe('–')
    expect(adminWhen(Number.NaN, now, 'en')).toBe('–')
  })
})
