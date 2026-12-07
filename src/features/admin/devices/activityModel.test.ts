// Tests for the activity log's logic: which server events are listed and as what, the filters, plays per day, and how far a play got.
import { describe, expect, it } from 'vitest'
import { countKinds, deviceKey, filterEvents, howFar, kindOf, logToEvents, playsPerDay } from './activityModel'

describe('kinds', () => {
  it('lists plays, sign-ins, failures, changes and the rest; leaves session noise and play stops out', () => {
    expect(['VideoPlayback', 'AuthenticationSucceeded', 'AuthenticationFailed', 'UserLockedOut', 'UserCreated', 'PluginInstalled'].map(kindOf)).toEqual(['play', 'signin', 'failed', 'failed', 'change', 'system'])
    expect(['SessionStarted', 'SessionEnded', 'VideoPlaybackStopped', '', null].map(kindOf)).toEqual([null, null, null, null, null])
  })
  it('drops the log plays when Playback Reporting gives them', () => {
    const entries = [
      { Id: 1, Type: 'VideoPlayback', Date: '2026-12-04T10:00:00Z', UserId: 'A-1', ItemId: 'B-2', Name: 'x is playing y' },
      { Id: 2, Type: 'AuthenticationSucceeded', Date: '2026-12-04T09:00:00Z', UserId: 'a1', ShortOverview: 'IP address: 192.0.2.1' },
      { Id: 3, Type: 'SessionStarted', Date: '2026-12-04T09:00:00Z', UserId: 'a1' },
    ]
    expect(logToEvents(entries, false).map((e) => [e.kind, e.userId, e.itemId])).toEqual([
      ['play', 'a1', 'b2'],
      ['signin', 'a1', null],
    ])
    expect(logToEvents(entries, true).map((e) => e.kind)).toEqual(['signin'])
  })
})

const ev = (at: number, kind: 'play' | 'signin', userId: string, device: string | null = null) => ({
  key: `${at}`, at, kind, userId, itemId: null, text: null, note: null, severity: null, client: device ? 'App' : null, device, method: null, seconds: null,
})

describe('filters and pages', () => {
  const d = (day: number, h: number) => new Date(2026, 11, day, h).getTime()
  const events = [ev(d(3, 9), 'play', 'u1', 'TV'), ev(d(4, 9), 'signin', 'u1'), ev(d(4, 10), 'play', 'u2', 'Phone'), ev(d(4, 11), 'play', 'u1', 'Phone')]
  it('filters by person, kind and device (a device keeps plays alone), newest first', () => {
    expect(filterEvents(events, { people: { kind: 'only', ids: ['u1'] }, device: null, kind: null }).map((e) => e.at)).toEqual([d(4, 11), d(4, 9), d(3, 9)])
    expect(filterEvents(events, { people: { kind: 'all' }, device: deviceKey('Phone', 'App'), kind: null }).map((e) => e.userId)).toEqual(['u1', 'u2'])
    expect(countKinds(events)).toEqual({ play: 3, signin: 1, failed: 0, change: 0, system: 0 })
  })
  it('counts plays per local day', () => {
    expect(playsPerDay(events, 2, d(4, 12)).map((x) => x.count)).toEqual([1, 2])
  })
})

describe('how far', () => {
  const hour = 3600 * 10_000_000
  it('finished from 90%, minutes of the length before, the position while playing, nothing without both figures', () => {
    expect(howFar(3300, hour)).toEqual({ state: 'finished' })
    expect(howFar(600, hour)).toEqual({ state: 'part', share: 600 / 3600, watchedMin: 10, totalMin: 60 })
    expect(howFar(null, hour)).toBeNull()
    expect(howFar(600, null)).toBeNull()
    expect(howFar(null, hour, { positionTicks: hour / 2 })).toEqual({ state: 'playing', share: 0.5 })
  })
})

describe('addressIn', () => {
  it('finds the address a note names', async () => {
    const { addressIn } = await import('./activityModel')
    expect(addressIn('IP address: 192.0.2.44')).toBe('192.0.2.44')
    expect(addressIn('IP address: 2001:db8::1')).toBe('2001:db8::1')
    expect(addressIn('Version 10.11')).toBeNull()
    expect(addressIn(null)).toBeNull()
  })
})
