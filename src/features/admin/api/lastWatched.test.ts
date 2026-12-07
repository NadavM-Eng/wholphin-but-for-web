// Tests for the last-watched reads: the per-person SQL accepts only a plain user id, titles of episodes name the show, and the newest play wins.
import { describe, expect, it } from 'vitest'
import { isReadOnlySelect } from './playStats'
import { LAST_PER_USER_QUERY, newestPerUser, recentQuery, titleOf } from './lastWatched'

describe('last watched', () => {
  it('sends only single read-only SELECTs, and never a user id that is not 32 hex digits', () => {
    expect(isReadOnlySelect(LAST_PER_USER_QUERY)).toBe(true)
    const q = recentQuery('0A1B2C3D-4E5F-6071-8293-A4B5C6D7E8F9')
    expect(q).toContain("UserId = '0a1b2c3d4e5f60718293a4b5c6d7e8f9'")
    expect(isReadOnlySelect(q)).toBe(true)
    expect(() => recentQuery("x' OR 1=1 --")).toThrow()
    expect(() => recentQuery('')).toThrow()
  })

  it('names an episode after its show', () => {
    expect(titleOf({ Type: 'Episode', SeriesName: 'Mock Shows', Name: 'Pilot' })).toBe('Mock Shows · Pilot')
    expect(titleOf({ Type: 'Movie', Name: 'Invented Film' })).toBe('Invented Film')
    expect(titleOf({ Type: 'Episode', SeriesName: 'Mock Shows' })).toBe('Mock Shows')
  })

  it('keeps the newest play of each person', () => {
    const plays = [
      { userId: 'a', itemId: '1', name: null, at: 10 },
      { userId: 'a', itemId: '2', name: null, at: 30 },
      { userId: 'b', itemId: '3', name: null, at: 20 },
      { userId: null, itemId: '4', name: null, at: 99 },
    ]
    const m = newestPerUser(plays)
    expect(m.get('a')?.itemId).toBe('2')
    expect(m.get('b')?.itemId).toBe('3')
    expect(m.size).toBe(2)
  })
})
