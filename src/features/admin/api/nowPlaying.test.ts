// Tests for the live-session order: the same rows in the same order whatever order the server sends and however their activity times move (two rows used to swap places every few seconds).
import type { SessionInfoDto } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { idleSessions } from '../overview/overviewModel'
import { toDeviceRows } from '../devices/devicesModel'
import { toNowPlayingRows } from './nowPlaying'

const playing = (id: string, user: string, device: string, activity: string): SessionInfoDto => ({
  Id: id,
  UserId: `u-${user}`,
  UserName: user,
  DeviceId: `d-${id}`,
  DeviceName: device,
  Client: 'Wholphin',
  LastActivityDate: activity,
  NowPlayingItem: { Id: `i-${id}`, Name: 'Item' },
  PlayState: { PositionTicks: 0 },
})

function shuffled<T>(list: readonly T[], seed: number): T[] {
  const out = [...list]
  let s = seed
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    const j = s % (i + 1)
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

describe('live session order', () => {
  const base = [playing('s3', 'Sam', 'TV', '2026-12-04T10:00:03Z'), playing('s1', 'Dana', 'Phone', '2026-12-04T10:00:01Z'), playing('s2', 'Dana', 'Laptop', '2026-12-04T10:00:02Z'), playing('s4', 'alex', 'TV', '2026-12-04T10:00:04Z')]

  it('is by person, then device, then session id, whatever the input order and activity times', () => {
    const expected = ['s4', 's2', 's1', 's3']
    for (let k = 0; k < 20; k++) {
      // every progress report moves a session's activity time; the server then lists it first
      const moved = base.map((s, i) => ({ ...s, LastActivityDate: new Date(Date.UTC(2026, 11, 4, 10, 0, (k * 7 + i * 13) % 60)).toISOString() }))
      expect(toNowPlayingRows(shuffled(moved, k + 1)).map((r) => r.sessionId)).toEqual(expected)
    }
  })

  it('orders idle sessions and devices in use the same steady way', () => {
    const idle = base.map(({ NowPlayingItem: _n, ...s }) => s)
    expect(idleSessions(shuffled(idle, 3)).map((s) => s.sessionId)).toEqual(idleSessions(shuffled(idle, 9)).map((s) => s.sessionId))
    const devices = [
      { Id: 'b', Name: 'Office PC', DateLastActivity: '2026-12-04T10:00:05Z' },
      { Id: 'a', Name: 'Living room TV', DateLastActivity: '2026-12-04T10:00:09Z' },
      { Id: 'c', Name: 'Old laptop', DateLastActivity: '2026-01-01T00:00:00Z' },
    ]
    const sessions = [{ DeviceId: 'a', IsActive: true }, { DeviceId: 'b', IsActive: true }]
    const later = devices.map((d) => (d.Id === 'b' ? { ...d, DateLastActivity: '2026-12-04T10:00:30Z' } : d))
    expect(toDeviceRows(devices, sessions, 'me').map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(toDeviceRows(shuffled(later, 5), sessions, 'me').map((r) => r.id)).toEqual(['a', 'b', 'c'])
  })
})
