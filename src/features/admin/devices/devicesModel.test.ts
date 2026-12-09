// Tests for the device list's logic: active and own devices first and never cleaned up, filters, grouping by person.
import { describe, expect, it } from 'vitest'
import { byPerson, byShow, cleanupCandidates, filterDevices, readDeviceShow, toDeviceRows } from './devicesModel'

const NOW = Date.UTC(2026, 11, 4, 12)
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString()
const devices = [
  { Id: 'a', Name: 'Office PC', AppName: 'Wholphin Web', LastUserId: 'u1', LastUserName: 'Sam', DateLastActivity: ago(0.01) },
  { Id: 'b', Name: 'Old laptop', CustomName: 'Spare laptop', AppName: 'Wholphin Web', LastUserId: 'u2', LastUserName: 'Robin', DateLastActivity: ago(120) },
  { Id: 'c', Name: 'Car tablet', AppName: 'Jellyfin Mobile', LastUserId: 'u2', LastUserName: 'Robin', DateLastActivity: ago(200) },
  { Id: 'me', Name: 'Workstation', AppName: 'Wholphin Web', LastUserId: 'u3', LastUserName: 'Alex', DateLastActivity: ago(400) },
  { Id: 'tv', Name: 'Den TV', AppName: 'Jellyfin Android TV', LastUserId: 'u1', LastUserName: 'Sam', DateLastActivity: ago(300) },
]
const sessions = [{ DeviceId: 'tv', IsActive: true }]

describe('device rows', () => {
  const rows = toDeviceRows(devices, sessions, 'me')
  it('puts devices in use first, then the most recently used; a custom name wins', () => {
    expect(rows.map((r) => r.id)).toEqual(['tv', 'a', 'b', 'c', 'me'])
    expect(rows.find((r) => r.id === 'b')?.name).toBe('Spare laptop')
  })
  it('never offers this browser or a device in use for clean-up', () => {
    expect(cleanupCandidates(rows, 90, NOW).map((r) => r.id)).toEqual(['b', 'c'])
    expect(cleanupCandidates(rows, 180, NOW).map((r) => r.id)).toEqual(['c'])
  })
  it('filters by text, person and app, and groups by person', () => {
    expect(filterDevices(rows, 'laptop', null, null).map((r) => r.id)).toEqual(['b'])
    expect(filterDevices(rows, '', 'u1', null).map((r) => r.id)).toEqual(['tv', 'a'])
    expect(filterDevices(rows, '', null, 'Jellyfin Mobile').map((r) => r.id)).toEqual(['c'])
    expect(byPerson(cleanupCandidates(rows, 90, NOW)).map((g) => [g.userName, g.devices.length])).toEqual([['Robin', 2]])
  })
  it('removes a device id only when every sign-in of it is old: one request signs them all out', () => {
    const shared = toDeviceRows(
      [
        // one browser, two people: Robin's sign-in is old, Sam used it yesterday
        { Id: 'den', Name: 'Den PC', LastUserId: 'u2', LastUserName: 'Robin', DateLastActivity: ago(200) },
        { Id: 'den', Name: 'Den PC', LastUserId: 'u1', LastUserName: 'Sam', DateLastActivity: ago(1) },
        // another, both sign-ins old: both rows go
        { Id: 'attic', Name: 'Attic TV', LastUserId: 'u2', LastUserName: 'Robin', DateLastActivity: ago(300) },
        { Id: 'attic', Name: 'Attic TV', LastUserId: 'u1', LastUserName: 'Sam', DateLastActivity: ago(250) },
      ],
      [],
      'me',
    )
    expect(cleanupCandidates(shared, 90, NOW).map((r) => `${r.id}/${r.userName}`)).toEqual(['attic/Sam', 'attic/Robin'])
  })
})

describe('the Devices tiles as filters', () => {
  const rows = toDeviceRows(devices, sessions, 'me')
  it('keeps what each tile counts', () => {
    expect(byShow(rows, 'all', NOW)).toHaveLength(rows.length)
    expect(byShow(rows, 'active', NOW).map((r) => r.id)).toEqual(['tv'])
    expect(byShow(rows, 'recent', NOW).map((r) => r.id)).toEqual(['a'])
    expect(byShow(rows, 'stale', NOW).map((r) => r.id)).toEqual(['tv', 'b', 'c', 'me'])
  })
  it('reads the address, anything unknown as all', () => {
    expect(readDeviceShow('stale')).toBe('stale')
    expect(readDeviceShow('nope')).toBe('all')
    expect(readDeviceShow(null)).toBe('all')
  })
})
