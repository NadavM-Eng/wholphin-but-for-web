// Intl formatting of the calendar in English and Hebrew: day headings, Today, times, period titles, weekday order and episode codes.
import { describe, expect, it } from 'vitest'
import { localeWeekStart } from './calendarDates'
import { episodeCode, formatDayHeading, formatPeriodTitle, formatTime, ltr, relativeDayName, weekdayNames } from './calendarFormat'

const today = new Date(2026, 10, 23, 10, 0) // Monday 23 November 2026

describe('episode codes', () => {
  it('pads and joins a run', () => {
    expect(episodeCode(1, 6, 6)).toBe('S01E06')
    expect(episodeCode(1, 1, 4)).toBe('S01E01–E04')
    expect(episodeCode(12, 101, 102)).toBe('S12E101–E102')
    expect(episodeCode(null, 1, 1)).toBeNull()
  })
  it('isolates left to right', () => {
    expect(ltr('S01E01')).toBe('⁦S01E01⁩')
  })
})

describe('Hebrew', () => {
  it('names today, tomorrow and yesterday through Intl', () => {
    expect(relativeDayName('2026-11-23', today, 'he')).toBe('היום')
    expect(relativeDayName('2026-11-24', today, 'he')).toBe('מחר')
    expect(relativeDayName('2026-11-22', today, 'he')).toBe('אתמול')
    expect(relativeDayName('2026-11-26', today, 'he')).toBeNull()
  })
  it('writes day headings with Hebrew day and month names', () => {
    const h = formatDayHeading('2026-11-23', 'he', today)
    expect(h).toContain('יום שני')
    expect(h).toContain('בנובמבר')
    expect(h).toContain('23')
    expect(h).not.toContain('2026')
    expect(formatDayHeading('2027-01-04', 'he', today)).toContain('2027')
  })
  it('uses a 24-hour clock with two-digit hours (spec: hourCycle h23)', () => {
    expect(formatTime(new Date(2026, 10, 23, 20, 5).getTime(), 'he')).toBe('20:05')
    expect(formatTime(new Date(2026, 10, 23, 8, 0).getTime(), 'he')).toBe('08:00')
  })
  it('titles an agenda range with two short dates (spec: "7 בדצמ׳ – 5 בינו׳")', () => {
    expect(formatPeriodTitle('agenda', { start: new Date(2026, 11, 7), end: new Date(2027, 0, 5) }, 'he')).toBe('7 בדצמ׳ – 5 בינו׳')
    expect(formatPeriodTitle('agenda', { start: new Date(2026, 11, 7), end: new Date(2027, 0, 5) }, 'en-US')).toBe('Dec 7 – Jan 5')
  })
  it('titles a day with the short date on phones', () => {
    const day = { start: new Date(2026, 11, 8), end: new Date(2026, 11, 8, 23, 59) }
    const dec = new Date(2026, 11, 8, 10, 0)
    expect(formatPeriodTitle('day', day, 'en-US', dec, true)).toBe('Tue, Dec 8')
    expect(formatPeriodTitle('day', day, 'he', dec, true)).toBe('יום ג׳, 8 בדצמ׳')
    expect(formatPeriodTitle('day', day, 'en-US', dec)).toBe('Tuesday, December 8')
  })
  it('titles a month and a week', () => {
    expect(formatPeriodTitle('month', { start: new Date(2026, 10, 1), end: new Date(2026, 10, 30) }, 'he')).toBe('נובמבר 2026')
    const week = formatPeriodTitle('week', { start: new Date(2026, 10, 22), end: new Date(2026, 10, 28, 23, 59) }, 'he')
    expect(week).toContain('נוב׳')
    expect(week).toContain('22')
    expect(week).toContain('28')
  })
  it('starts the week on Sunday and lists Hebrew weekday names in that order', () => {
    const names = weekdayNames(localeWeekStart('he'), 'he', 'long')
    // the desktop month header drops "יום" (board C3-Rtl-Desktop-Month)
    expect(names[0]).toBe('ראשון')
    expect(names[6]).toBe('שבת')
    // the phone grid's narrow letters carry a geresh
    expect(weekdayNames(0, 'he', 'narrow')).toEqual(['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'])
  })
})

describe('English', () => {
  it('capitalizes Today', () => {
    expect(relativeDayName('2026-11-23', today, 'en')).toBe('Today')
    expect(relativeDayName('2026-11-24', today, 'en')).toBe('Tomorrow')
  })
  it('uses a 12-hour clock in US English', () => {
    expect(formatTime(new Date(2026, 10, 23, 20, 5).getTime(), 'en-US')).toMatch(/^8:05\sPM$/)
  })
  it('orders weekdays from Monday when asked', () => {
    expect(weekdayNames(1, 'en', 'short')).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
  })
  it('writes headings', () => {
    expect(formatDayHeading('2026-11-23', 'en', today)).toBe('Monday, November 23')
  })
})
