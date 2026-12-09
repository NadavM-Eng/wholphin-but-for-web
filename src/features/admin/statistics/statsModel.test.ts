// Tests for Statistics' figures with invented people and titles: rows, chips, tiles and each requester's share.
import { describe, expect, it } from 'vitest'
import { buildRows, byRequester, chipCounts, inChip, percent, requestState, scope, tiles, visibleRows, type ItemInfo, type StatsRequest, type Viewing } from './statsModel'

const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 8, 12)
const ago = (d: number) => NOW - d * DAY

const ROBIN = 'a0000000000000000000000000000001'
const SAM = 'a0000000000000000000000000000002'
const ALEX = 'a0000000000000000000000000000003'
const people = new Map([
  [ROBIN, 'Robin'],
  [SAM, 'Sam'],
  [ALEX, 'Alex'],
])

const req = (id: number, over: Partial<StatsRequest>): StatsRequest => ({
  id,
  createdAt: ago(10),
  status: 2,
  kind: 'movie',
  is4k: false,
  tmdbId: 100 + id,
  requester: { seerrId: 1, jellyfinId: ROBIN, name: 'Robin' },
  itemIds: [],
  arrivedAt: null,
  ...over,
})

const item = (title: string, kind: 'movie' | 'tv' = 'movie'): ItemInfo => ({ title, year: 2024, kind, imageTag: null, sizeBytes: 5e9 })

const requests: StatsRequest[] = [
  // the requester finished it, Sam started it, Alex finished it
  req(1, { itemIds: ['i1'], arrivedAt: ago(40), createdAt: ago(41) }),
  // only others watched (Sam finished), the requester started
  req(2, { itemIds: ['i2'], arrivedAt: ago(20), createdAt: ago(21), requester: { seerrId: 2, jellyfinId: ALEX, name: 'Alex' } }),
  // nobody, arrived 45 days ago
  req(3, { itemIds: ['i3'], arrivedAt: ago(45), createdAt: ago(46) }),
  // nobody, arrived 5 days ago
  req(4, { itemIds: ['i4'], arrivedAt: ago(5), createdAt: ago(6) }),
  // waiting, declined, failed (not in the library)
  req(5, { status: 1, createdAt: ago(2) }),
  req(6, { status: 3, createdAt: ago(3), requester: { seerrId: 2, jellyfinId: ALEX, name: 'Alex' } }),
  req(7, { status: 4, createdAt: ago(200) }),
  // a 4K copy: watched in HD counts for the same title
  req(8, { is4k: true, itemIds: ['i8k', 'i8'], arrivedAt: ago(12), createdAt: ago(13), requester: { seerrId: 3, jellyfinId: SAM, name: 'Sam' } }),
]
const items = new Map([
  ['i1', item('The Lantern Keeper')],
  ['i2', item('Paper Moons', 'tv')],
  ['i3', item('Northbound')],
  ['i4', item('Low Tide')],
  ['i8', item('Static Bloom')],
])
const v = (userId: string, state: 'finished' | 'started', lastDaysAgo: number, firstDaysAgo: number | null = null): Viewing => ({ userId, state, lastAt: ago(lastDaysAgo), firstAt: firstDaysAgo == null ? null : ago(firstDaysAgo) })
const views = new Map([
  ['i1', [v(ROBIN, 'finished', 30, 39), v(SAM, 'started', 2), v(ALEX, 'finished', 1, 35)]],
  ['i2', [v(ALEX, 'started', 3), v(SAM, 'finished', 4)]],
  ['i8', [v(SAM, 'finished', 2)]],
])
const titles = new Map([['movie:105', { title: 'Brightwater', year: 2025 }]])

const rows = buildRows(requests, items, views, people, titles, 'Unknown title')
const row = (id: number) => rows.find((r) => r.id === id)!

describe('rows', () => {
  it('knows where each request stands', () => {
    expect(rows.map((r) => r.state)).toEqual(['arrived', 'arrived', 'arrived', 'arrived', 'pending', 'declined', 'failed', 'arrived'])
    expect(requestState({ status: 5, itemIds: [] })).toBe('approved')
  })
  it('separates the requester from the others, finished first', () => {
    expect(row(1).requesterWatched).toBe('finished')
    expect(row(1).others.map((o) => [o.person.name, o.state])).toEqual([
      ['Alex', 'finished'],
      ['Sam', 'started'],
    ])
    expect(row(2).requesterWatched).toBe('started')
  })
  it('counts days from arrival to the first play when Playback Reporting knows it', () => {
    expect(row(1).daysToFirst).toBe(1)
    expect(row(2).daysToFirst).toBeNull()
  })
  it('takes a title from the library, else from Seerr, else says it is unknown', () => {
    expect(row(1).title).toBe('The Lantern Keeper')
    expect(row(5).title).toBe('Brightwater')
    expect(row(6).title).toBe('Unknown title')
  })
  it('counts watching another copy of the same title (4K and HD)', () => {
    expect(row(8).requesterWatched).toBe('finished')
    expect(row(8).itemId).toBe('i8')
  })
})

describe('chips and tiles', () => {
  it('sorts requests under the chips', () => {
    expect(chipCounts(rows, 30, NOW)).toEqual({ all: 8, own: 2, others: 1, nobody: 1, waiting: 3 })
    expect(chipCounts(rows, 7, NOW).nobody).toBe(1)
    expect(inChip(row(4), 'nobody', 0, NOW)).toBe(true)
  })
  it('fills the four tiles', () => {
    expect(tiles(rows, NOW)).toEqual({ requests: 8, arrived: 5, own: 2, others: 2, stale: 1 })
  })
  it('keeps the period and the requester asked for', () => {
    expect(scope(rows, 30, null, NOW).map((r) => r.id)).toEqual([2, 4, 5, 6, 8])
    expect(scope(rows, 0, SAM, NOW).map((r) => r.id)).toEqual([8])
  })
  it('searches and orders the table', () => {
    expect(visibleRows(rows, 'all', 30, 'moon', 'newest', NOW, 'en').map((r) => r.id)).toEqual([2])
    expect(visibleRows(rows, 'all', 30, '', 'oldest', NOW, 'en').map((r) => r.id)).toEqual([3, 1, 2, 8, 4, 5, 6, 7])
  })
})

describe('people', () => {
  it('counts each requester’s requests and what came of them', () => {
    const list = byRequester(rows)
    expect(list.map((p) => [p.person.name, p.requests, p.arrived, p.waiting, p.declined, p.failed])).toEqual([
      ['Robin', 5, 3, 1, 0, 1],
      ['Alex', 2, 1, 0, 1, 0],
      ['Sam', 1, 1, 0, 0, 0],
    ])
    const robin = list[0]!
    expect(percent(robin.own, 'en')).toBe('33%')
    expect(percent(robin.others, 'en')).toBe('33%')
    expect(percent(null, 'en')).toBe('–')
  })
})
