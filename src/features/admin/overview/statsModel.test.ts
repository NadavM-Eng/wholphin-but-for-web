// Unit tests of the Overview's chart figures: periods and day buckets, filters, the trend, apps and libraries, sign-ins, the number formats.
import { describe, expect, it } from 'vitest'
import { addDays, buildStats, localDay, niceMax, normaliseId, OTHER_APPS, percentShares, periodStart, shortNumber, type PlayEvent, type StatsInput } from './statsModel'

const NOW = new Date(2026, 11, 4, 20, 0).getTime() // a Friday evening, local time
const at = (daysAgo: number, hour = 21) => {
  const d = new Date(NOW)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo, hour, 15).getTime()
}
const play = (over: Partial<PlayEvent>): PlayEvent => ({ at: at(0), userId: 'u1', itemId: 'i1', client: 'Wholphin', method: 'direct', seconds: 600, ...over })

const base = (over: Partial<StatsInput> = {}): StatsInput => ({
  source: 'plugin',
  plays: [],
  signIns: [],
  days: 7,
  nowMs: NOW,
  userId: null,
  libraryId: null,
  libraryOf: (id) => (id.startsWith('m') ? 'lib-movies' : id.startsWith('s') ? 'lib-shows' : null),
  libraries: [
    { id: 'lib-movies', name: 'Movies' },
    { id: 'lib-shows', name: 'Shows' },
  ],
  coveredFromMs: 0,
  ...over,
})

describe('periods', () => {
  it('a 7-day period starts at local midnight six days ago and has one bucket per day', () => {
    expect(periodStart(NOW, 7)).toBe(addDays(localDay(NOW), -6))
    const s = buildStats(base({ plays: [play({ at: at(0) }), play({ at: at(6) }), play({ at: at(7) })] }))
    expect(s.perDay).toHaveLength(7)
    expect(s.perDay[0]!.count).toBe(1)
    expect(s.perDay[6]!.count).toBe(1)
    expect(s.totalPlays).toBe(2)
  })

  it('the trend compares with the period before only when that one is covered and had plays', () => {
    const plays = [play({ at: at(1) }), play({ at: at(2) }), play({ at: at(3) }), play({ at: at(9) }), play({ at: at(10) })]
    expect(buildStats(base({ plays })).trendPercent).toBe(50)
    // the source does not reach back far enough: no trend claimed
    expect(buildStats(base({ plays, coveredFromMs: periodStart(NOW, 7) })).trendPercent).toBeNull()
    expect(buildStats(base({ plays: plays.slice(0, 3) })).trendPercent).toBeNull()
    expect(buildStats(base({ plays: [play({ at: at(1) }), play({ at: at(8) }), play({ at: at(9) })] })).trendPercent).toBe(-50)
  })
})

describe('filters', () => {
  it('a person keeps that person only; ids compare without dashes and case', () => {
    const plays = [play({ userId: 'AB-CD' }), play({ userId: 'ef' })]
    expect(buildStats(base({ plays, userId: 'abcd' })).totalPlays).toBe(1)
  })

  it('a library keeps its plays; plays whose library is not known yet are held back and flagged', () => {
    const plays = [play({ itemId: 'm1' }), play({ itemId: 's1' }), play({ itemId: 'x1' })]
    const s = buildStats(base({ plays, libraryId: 'lib-shows' }))
    expect(s.totalPlays).toBe(1)
    const pending = buildStats(base({ plays, libraryId: 'lib-shows', libraryOf: () => undefined }))
    expect(pending.totalPlays).toBe(0)
    expect(pending.librariesPending).toBe(true)
  })
})

describe('charts', () => {
  it('hours: Monday first, plays from both sources, time watched only from the plugin', () => {
    const friday = play({ at: at(0, 21), seconds: 1200 })
    const plugin = buildStats(base({ plays: [friday, { ...friday, seconds: 600 }] }))
    expect(plugin.hours[4]![21]).toBe(2)
    expect(plugin.hourSeconds?.[4]![21]).toBe(1800)
    const core = buildStats(base({ source: 'core', plays: [{ ...friday, client: null, method: null, seconds: null }] }))
    expect(core.hours[4]![21]).toBe(1)
    expect(core.hourSeconds).toBeNull()
  })

  it('apps: the four biggest by name, the rest and unnamed clients as Other; shares add up to 100', () => {
    const names = ['A', 'A', 'A', 'B', 'B', 'C', 'D', 'E', '']
    const s = buildStats(base({ plays: names.map((client) => play({ client })) }))
    expect(s.apps.map((a) => a.label)).toEqual(['A', 'B', 'C', 'D', OTHER_APPS])
    expect(s.apps.at(-1)!.count).toBe(2)
    expect(s.apps.reduce((a, b) => a + b.percent, 0)).toBe(100)
    expect(buildStats(base({ source: 'core', plays: [play({})] })).apps).toEqual([])
  })

  it('libraries: totals with the transcoded part, biggest first; no split from the activity log', () => {
    const plays = [play({ itemId: 'm1', method: 'transcode' }), play({ itemId: 'm2' }), play({ itemId: 's1' })]
    const s = buildStats(base({ plays }))
    expect(s.libraries).toEqual([
      { id: 'lib-movies', name: 'Movies', total: 2, transcoded: 1 },
      { id: 'lib-shows', name: 'Shows', total: 1, transcoded: 0 },
    ])
    expect(buildStats(base({ source: 'core', plays })).libraries[0]!.transcoded).toBeNull()
  })

  it('sign-ins per day; a person filter drops failed attempts (they carry no user)', () => {
    const signIns = [
      { at: at(0), userId: 'u1', failed: false },
      { at: at(0), userId: null, failed: true },
      { at: at(2), userId: 'u2', failed: false },
    ]
    const s = buildStats(base({ signIns }))
    expect([s.signInsOk, s.signInsFailed]).toEqual([2, 1])
    expect(s.signInsPerDay[6]).toMatchObject({ ok: 1, failed: 1 })
    const one = buildStats(base({ signIns, userId: 'u1' }))
    expect([one.signInsOk, one.signInsFailed]).toEqual([1, 0])
  })
})

describe('helpers', () => {
  it('normaliseId drops dashes, case and the empty all-zero id', () => {
    expect(normaliseId('AB-cd')).toBe('abcd')
    expect(normaliseId('00000000-0000-0000-0000-000000000000')).toBeNull()
    expect(normaliseId(undefined)).toBeNull()
  })

  it('percentShares rounds to exactly 100', () => {
    expect(percentShares([1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(100)
    expect(percentShares([0, 0])).toEqual([0, 0])
  })

  it('niceMax rounds an axis up to 1, 1.5, 2, 2.5... times a power of ten', () => {
    expect(niceMax(37)).toBe(40)
    expect(niceMax(812)).toBe(1000)
    expect(niceMax(0)).toBe(1)
  })

  it('shortNumber groups below 10,000 and is compact above', () => {
    expect(shortNumber(4984, 'en')).toBe('4,984')
    expect(shortNumber(18_512, 'en')).toBe('18.5K')
  })
})
