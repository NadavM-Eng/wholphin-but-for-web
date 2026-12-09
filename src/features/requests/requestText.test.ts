// Tests the Request content wording helpers: the kind lines with isolated years, the request date in English and Hebrew, and the status's second line.
import { describe, expect, it } from 'vitest'
import { filmLine, formatRequestDate, inLibraryLine, ltr, requestedSeasonsLine, showLine, statusSubLine } from './requestText'
import type { RowState } from './requestStatus'

const t = (key: string, o?: Record<string, unknown>) => (o ? `${key}${JSON.stringify(o)}` : key)

const row = (r: Partial<RowState>): RowState => ({ status: 'none', action: null, by: null, askedAt: null, cancelId: null, seasonsInLibrary: [], ...r })

describe('kind lines', () => {
  it('isolates the year and counts the seasons', () => {
    expect(filmLine(t, 2025)).toBe(`web_request_film_year{"year":"${ltr(2025)}"}`)
    expect(filmLine(t, null)).toBe('web_request_film_plain')
    expect(showLine(t, 2026, 4)).toBe(`web_request_show_seasons{"year":"${ltr(2026)}","count":4}`)
    expect(showLine(t, 2026, null)).toBe(`web_request_show_year{"year":"${ltr(2026)}"}`)
    expect(showLine(t, null, 4)).toBe('web_request_show_plain')
  })

  it('names the requested seasons and the seasons in the library', () => {
    expect(requestedSeasonsLine(t, [2])).toBe(`web_request_show_season{"n":"${ltr(2)}"}`)
    expect(requestedSeasonsLine(t, [1, 2])).toBe(`web_request_show_season_list{"list":"${ltr('1, 2')}"}`)
    expect(requestedSeasonsLine(t, [])).toBe('web_request_show_plain')
    expect(inLibraryLine(t, [])).toBeNull()
    expect(inLibraryLine(t, [1])).toBe(`web_request_season_in_library{"n":"${ltr(1)}"}`)
  })
})

describe('formatRequestDate', () => {
  const now = new Date(2026, 11, 8)

  it('is short in English, with the long month in Hebrew', () => {
    expect(formatRequestDate('2026-12-06T12:00:00', 'en-US', now)).toBe('Dec 6')
    expect(formatRequestDate('2026-12-06T12:00:00', 'he', now)).toBe('6 בדצמבר')
  })

  it('adds the year for another year, and gives nothing for no date', () => {
    expect(formatRequestDate('2025-11-15T12:00:00', 'en-US', now)).toBe('Nov 15, 2025')
    expect(formatRequestDate(null, 'en', now)).toBeNull()
    expect(formatRequestDate('not a date', 'en', now)).toBeNull()
  })
})

describe('statusSubLine', () => {
  const now = Date.parse('2026-12-08T12:00:00')

  it('says who asked and when', () => {
    expect(statusSubLine(t, row({ status: 'waiting', by: 'other' }), 'en', now)).toBe('web_request_by_other')
    expect(statusSubLine(t, row({ status: 'waiting', by: 'you', askedAt: '2026-12-06T12:00:00' }), 'en', now)).toBe('web_request_by_you_on{"date":"Dec 6"}')
    expect(statusSubLine(t, row({ status: 'approved', by: 'you', askedAt: '2026-12-08T11:59:30' }), 'en', now)).toBe('web_request_asked_just_now')
  })

  it('says why it was declined and which seasons are there', () => {
    expect(statusSubLine(t, row({ status: 'declined' }), 'en', now)).toBe('web_request_declined_reason')
    expect(statusSubLine(t, row({ status: 'partly', seasonsInLibrary: [1] }), 'en', now)).toBe(`web_request_season_in_library{"n":"${ltr(1)}"}`)
    expect(statusSubLine(t, row({ status: 'library' }), 'en', now)).toBeNull()
    expect(statusSubLine(t, row({ status: 'failed' }), 'en', now)).toBeNull()
  })
})
