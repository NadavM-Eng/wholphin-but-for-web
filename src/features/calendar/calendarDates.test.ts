// Local-day arithmetic of the calendar across time zones, DST changes and week starts.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  addDays,
  dayKey,
  daysBetween,
  eventTime,
  fetchRange,
  fromDayKey,
  localeWeekStart,
  resolveWeekStart,
  startOfWeek,
  stepAnchor,
  viewRange,
  weekdayFromName,
} from './calendarDates'

/** Runs the tests of a block in a time zone (Node applies a new TZ at once). */
function inZone(tz: string) {
  beforeAll(() => {
    vi.stubEnv('TZ', tz)
  })
  afterAll(() => {
    vi.unstubAllEnvs()
  })
}

describe('film days (00:00 UTC) are re-anchored to the local day', () => {
  for (const tz of ['America/Los_Angeles', 'UTC', 'Asia/Jerusalem', 'Pacific/Auckland']) {
    describe(tz, () => {
      inZone(tz)
      it('keeps 27 November on 27 November, all day', () => {
        const t = eventTime('2026-11-27T00:00:00.0000000Z', true)!
        expect(t.day).toBe('2026-11-27')
        expect(t.allDay).toBe(true)
        expect(t.showTime).toBe(false)
        expect(t.at).toBe(new Date(2026, 10, 27).getTime())
      })
    })
  }
})

describe('episodes are instants shown in local time', () => {
  describe('west of UTC', () => {
    inZone('America/New_York')
    it('puts 03:30 UTC on the previous local evening', () => {
      const t = eventTime('2026-11-24T03:30:00Z', false)!
      expect(t.day).toBe('2026-11-23')
      expect(new Date(t.at).getHours()).toBe(22)
      expect(t.showTime).toBe(true)
    })
    it('keeps an episode at 23:59 local on its own day (spanning midnight in UTC)', () => {
      expect(eventTime('2026-11-24T04:59:00Z', false)!.day).toBe('2026-11-23')
      expect(eventTime('2026-11-24T05:00:00Z', false)!.day).toBe('2026-11-24')
    })
    it('hides the time of an episode at exactly 00:00 local', () => {
      const t = eventTime('2026-11-24T05:00:00Z', false)!
      expect(t.allDay).toBe(false)
      expect(t.showTime).toBe(false)
    })
  })
  describe('east of UTC', () => {
    inZone('Asia/Jerusalem')
    it('puts 22:30 UTC on the next local day', () => {
      expect(eventTime('2026-11-23T22:30:00Z', false)!.day).toBe('2026-11-24')
    })
  })
  it('returns null for a date that does not parse', () => {
    expect(eventTime('soon', false)).toBeNull()
    expect(eventTime('soon', true)).toBeNull()
  })
})

describe('DST changes', () => {
  describe('Europe/London, clocks go forward on 29 March 2026', () => {
    inZone('Europe/London')
    it('steps one calendar day at a time over the 23-hour day', () => {
      const s = new Date(2026, 2, 28)
      expect(dayKey(addDays(s, 1))).toBe('2026-03-29')
      expect(dayKey(addDays(s, 2))).toBe('2026-03-30')
      expect(daysBetween(s, new Date(2026, 2, 31, 23, 59))).toEqual(['2026-03-28', '2026-03-29', '2026-03-30', '2026-03-31'])
    })
    it('steps over the 25-hour day in October', () => {
      expect(daysBetween(new Date(2026, 9, 24), new Date(2026, 9, 26))).toEqual(['2026-10-24', '2026-10-25', '2026-10-26'])
    })
  })
  describe('America/Santiago, where the clocks jump at midnight', () => {
    inZone('America/Santiago')
    it('keeps the day even when local midnight does not exist', () => {
      // 2026-09-06 00:00 does not exist in Santiago (clocks jump to 01:00)
      const d = fromDayKey('2026-09-06')
      expect(dayKey(d)).toBe('2026-09-06')
      expect(dayKey(addDays(d, 1))).toBe('2026-09-07')
    })
  })
})

describe('first day of the week', () => {
  it('reads the plugin setting', () => {
    expect(weekdayFromName('Monday')).toBe(1)
    expect(weekdayFromName(' sunday ')).toBe(0)
    expect(weekdayFromName('Lundi')).toBeNull()
    expect(weekdayFromName(null)).toBeNull()
  })
  it('falls back to the locale: Sunday in Hebrew and US English, Monday in British English and German, Saturday in Egyptian Arabic', () => {
    expect(localeWeekStart('he')).toBe(0)
    expect(localeWeekStart('he-IL')).toBe(0)
    expect(localeWeekStart('en-US')).toBe(0)
    expect(localeWeekStart('en-GB')).toBe(1)
    expect(localeWeekStart('de')).toBe(1)
    expect(localeWeekStart('ar-EG')).toBe(6)
  })
  it('lets the plugin setting win over the locale', () => {
    expect(resolveWeekStart('Monday', 'he')).toBe(1)
    expect(resolveWeekStart(null, 'he')).toBe(0)
    expect(resolveWeekStart('', 'en-GB')).toBe(1)
  })
  it('finds the start of the week', () => {
    // Wednesday 25 November 2026
    const wed = new Date(2026, 10, 25)
    expect(dayKey(startOfWeek(wed, 1))).toBe('2026-11-23')
    expect(dayKey(startOfWeek(wed, 0))).toBe('2026-11-22')
    expect(dayKey(startOfWeek(wed, 6))).toBe('2026-11-21')
    expect(dayKey(startOfWeek(new Date(2026, 10, 22), 0))).toBe('2026-11-22')
  })
})

describe('ranges', () => {
  const wed = new Date(2026, 10, 25, 15, 0)
  const keys = (r: { start: Date; end: Date }) => [dayKey(r.start), dayKey(r.end)]

  it('gives each view its days', () => {
    expect(keys(viewRange('day', wed, 1))).toEqual(['2026-11-25', '2026-11-25'])
    expect(keys(viewRange('week', wed, 1))).toEqual(['2026-11-23', '2026-11-29'])
    expect(keys(viewRange('week', wed, 0))).toEqual(['2026-11-22', '2026-11-28'])
    expect(keys(viewRange('month', wed, 1))).toEqual(['2026-11-01', '2026-11-30'])
    expect(keys(viewRange('agenda', wed, 1))).toEqual(['2026-11-25', '2026-12-24'])
    const r = viewRange('day', wed, 1)
    expect(r.start.getHours()).toBe(0)
    expect(r.end.getHours()).toBe(23)
    expect(r.end.getMilliseconds()).toBe(999)
  })

  it('fetches whole weeks or the month grid, one day wider on each side', () => {
    expect(keys(fetchRange('day', wed, 1))).toEqual(['2026-11-22', '2026-11-30'])
    expect(keys(fetchRange('week', wed, 1))).toEqual(['2026-11-22', '2026-11-30'])
    // November 2026 grid from Monday: 26 October .. 6 December
    expect(keys(fetchRange('month', wed, 1))).toEqual(['2026-10-25', '2026-12-07'])
    expect(keys(fetchRange('agenda', wed, 1))).toEqual(['2026-11-24', '2026-12-25'])
  })

  it('shares one fetch range between the days of a week', () => {
    const a = fetchRange('day', new Date(2026, 10, 23), 1)
    const b = fetchRange('day', new Date(2026, 10, 29), 1)
    expect(a.start.getTime()).toBe(b.start.getTime())
  })

  it('steps by the view', () => {
    expect(dayKey(stepAnchor('day', wed, 1))).toBe('2026-11-26')
    expect(dayKey(stepAnchor('week', wed, -1))).toBe('2026-11-18')
    expect(dayKey(stepAnchor('month', new Date(2026, 0, 31), 1))).toBe('2026-02-01')
    expect(dayKey(stepAnchor('agenda', wed, 1))).toBe('2026-12-25')
  })
})
