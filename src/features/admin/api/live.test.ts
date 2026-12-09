// Tests of the admin live layer: the message reducer, the polling fallback, and the admin panel's ref-counted share of the app's live connection.
import type { Api } from '@jellyfin/sdk'
import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveListener } from '../../../api/live/connection'
import { acquireAdminSocket, ADMIN_TOPICS, type AdminLiveEnv } from './adminSocket'
import { adminKeys, liveTargets } from './keys'
import { activeSessions, applyLiveMessage, type LiveMessage, type LiveSink } from './liveReducer'
import { pollInterval, POLL_MS, resetAdminLive, useAdminLiveStore } from './liveStore'

function fakeSink() {
  const cache = new Map<string, unknown>()
  const invalidated: string[] = []
  const flags: Record<string, unknown> = {}
  const power: [string, number][] = []
  const k = (key: readonly unknown[]) => JSON.stringify(key)
  const sink: LiveSink = {
    update: (key, updater) => {
      const next = updater(cache.get(k(key)) as never)
      if (next !== undefined) cache.set(k(key), next)
    },
    invalidate: (key) => void invalidated.push(k(key)),
    flags: (patch) => void Object.assign(flags, patch),
    power: (state, at) => void power.push([state, at]),
  }
  return { sink, cache, invalidated, flags, power, k }
}

const msg = (m: unknown) => m as LiveMessage

describe('applyLiveMessage', () => {
  it('writes Sessions and ScheduledTasksInfo into the cache', () => {
    const { sink, cache, k } = fakeSink()
    applyLiveMessage(msg({ MessageType: 'Sessions', Data: [{ Id: 's1' }] }), sink)
    applyLiveMessage(msg({ MessageType: 'ScheduledTasksInfo', Data: [{ Id: 't1', State: 'Running' }] }), sink)
    expect(cache.get(k(adminKeys.sessions()))).toEqual([{ Id: 's1' }])
    expect(cache.get(k(adminKeys.tasks()))).toEqual([{ Id: 't1', State: 'Running' }])
  })

  it('treats ActivityLogEntry as "refetch" of the log and of every page about people, and never reads its data', () => {
    const { sink, cache, invalidated, k } = fakeSink()
    applyLiveMessage(msg({ MessageType: 'ActivityLogEntry', Data: [] }), sink)
    expect(invalidated).toEqual([adminKeys.activityArea(), ...liveTargets.people()].map(k))
    expect(invalidated).toContain(k([null, null, 'admin', 'users', 'list']))
    expect(cache.size).toBe(0)
  })

  it('reads the device lists again only when a session list brings or drops a device', () => {
    const { sink, invalidated, k } = fakeSink()
    const s = (...ids: string[]) => msg({ MessageType: 'Sessions', Data: ids.map((d) => ({ Id: `s-${d}`, DeviceId: d })) })
    applyLiveMessage(s('a'), sink)
    expect(invalidated).toEqual(liveTargets.devices().map(k))
    invalidated.length = 0
    applyLiveMessage(s('a'), sink)
    applyLiveMessage(s('a'), sink)
    expect(invalidated).toEqual([])
    applyLiveMessage(s('a', 'b'), sink)
    expect(invalidated).toEqual(liveTargets.devices().map(k))
  })

  it('refreshes libraries on LibraryChanged and after a task, users on a pushed user, Live TV on timers', () => {
    const cases: [string, readonly (readonly unknown[])[]][] = [
      ['LibraryChanged', liveTargets.libraries()],
      ['UserUpdated', liveTargets.users()],
      ['UserDeleted', liveTargets.users()],
      ['TimerCreated', liveTargets.liveTv()],
      ['SeriesTimerCancelled', liveTargets.liveTv()],
    ]
    for (const [type, keys] of cases) {
      const { sink, cache, invalidated, k } = fakeSink()
      applyLiveMessage(msg({ MessageType: type, Data: {} }), sink)
      expect(invalidated, type).toEqual(keys.map(k))
      expect(cache.size).toBe(0)
    }
    const { sink, invalidated, k } = fakeSink()
    applyLiveMessage(msg({ MessageType: 'ScheduledTaskEnded', Data: { Key: 'RefreshLibrary' } }), sink)
    expect(invalidated).toEqual([adminKeys.tasks(), ...liveTargets.afterTask()].map(k))
  })

  it('marks a task idle with its result when ScheduledTaskEnded arrives', () => {
    const { sink, cache, invalidated, k } = fakeSink()
    cache.set(k(adminKeys.tasks()), [
      { Id: 'a', Key: 'KeyA', State: 'Running', CurrentProgressPercentage: 40 },
      { Id: 'b', Key: 'KeyB', State: 'Running', CurrentProgressPercentage: 10 },
    ])
    applyLiveMessage(msg({ MessageType: 'ScheduledTaskEnded', Data: { Id: 'x', Key: 'KeyA', Status: 'Failed' } }), sink)
    const tasks = cache.get(k(adminKeys.tasks())) as Array<Record<string, unknown>>
    expect(tasks[0]).toEqual({ Id: 'a', Key: 'KeyA', State: 'Idle', LastExecutionResult: { Id: 'x', Key: 'KeyA', Status: 'Failed' } })
    expect(tasks[1]?.State).toBe('Running')
    expect(invalidated).toContain(k(adminKeys.tasks()))
  })

  it('tracks refresh progress and drops finished items', () => {
    const { sink, cache, k } = fakeSink()
    applyLiveMessage(msg({ MessageType: 'RefreshProgress', Data: { ItemId: 'lib', Progress: '42.5' } }), sink)
    expect(cache.get(k(adminKeys.refreshProgress()))).toEqual({ lib: 42.5 })
    applyLiveMessage(msg({ MessageType: 'RefreshProgress', Data: { ItemId: 'lib', Progress: '100' } }), sink)
    expect(cache.get(k(adminKeys.refreshProgress()))).toEqual({})
  })

  it('sets the restart and power flags', () => {
    const { sink, flags, power, invalidated, k } = fakeSink()
    applyLiveMessage(msg({ MessageType: 'RestartRequired' }), sink)
    applyLiveMessage(msg({ MessageType: 'ServerRestarting' }), sink, 1000)
    expect(flags).toEqual({ restartRequired: true })
    expect(invalidated).toContain(k(adminKeys.systemInfo()))
    applyLiveMessage(msg({ MessageType: 'ServerShuttingDown' }), sink, 2000)
    // the time of the message is stamped with the state (the reducer is given the clock, it never reads it)
    expect(power).toEqual([['restarting', 1000], ['shuttingDown', 2000]])
  })

  it('records package installs and refreshes plugins when one completes', () => {
    const { sink, cache, invalidated, k } = fakeSink()
    applyLiveMessage(msg({ MessageType: 'PackageInstalling', Data: { Guid: 'g', Name: 'P', Version: '1' } }), sink)
    expect(cache.get(k(adminKeys.packageInstalls()))).toEqual({ g: { state: 'installing', name: 'P', version: '1' } })
    expect(invalidated).toEqual([])
    applyLiveMessage(msg({ MessageType: 'PackageInstallationCompleted', Data: { Guid: 'g', Name: 'P', Version: '1' } }), sink)
    expect(invalidated).toContain(k(adminKeys.plugins()))
  })

  it('ignores message types it does not know', () => {
    const { sink, cache, invalidated } = fakeSink()
    applyLiveMessage(msg({ MessageType: 'UserDataChanged', Data: {} }), sink)
    applyLiveMessage(msg({ MessageType: 'SomethingNew', Data: {} }), sink)
    expect(cache.size + invalidated.length).toBe(0)
  })
})

describe('sessions pushed over the socket', () => {
  const now = Date.parse('2026-11-28T12:00:00Z')
  it('are cut to the window the HTTP read uses', () => {
    const { sink, cache, k } = fakeSink()
    applyLiveMessage(
      msg({
        MessageType: 'Sessions',
        Data: [
          { Id: 'fresh', LastActivityDate: '2026-11-28T11:50:00Z' },
          { Id: 'stale', LastActivityDate: '2026-11-28T11:40:00Z' },
          { Id: 'undated' },
        ],
      }),
      sink,
      now,
    )
    expect((cache.get(k(adminKeys.sessions())) as { Id: string }[]).map((s) => s.Id)).toEqual(['fresh', 'undated'])
    expect(activeSessions([{ Id: 'edge', LastActivityDate: '2026-11-28T11:44:00Z' }], now)).toHaveLength(1)
  })
})

describe('polling fallback', () => {
  it('polls fast while the socket is down and slowly (30 s) while it is up', () => {
    expect(pollInterval(false, POLL_MS.sessions)).toBe(2000)
    expect(pollInterval(false, POLL_MS.tasks)).toBe(10000)
    expect(pollInterval(false, POLL_MS.activity)).toBe(30000)
    expect(pollInterval(true, POLL_MS.sessions)).toBe(30000)
  })
})

/** A pretend shared connection: who listens, which Start types are held, and an up/down switch. */
function fakeConnection(upAtStart = false) {
  const listeners = new Set<LiveListener>()
  const topics = new Map<string, number>()
  let up = upAtStart
  const env: AdminLiveEnv = {
    subscribe: (l) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    acquireTopics: (types) => {
      for (const t of types) topics.set(t, (topics.get(t) ?? 0) + 1)
      return () => {
        for (const t of types) topics.set(t, (topics.get(t) ?? 1) - 1)
      }
    },
    isUp: () => up,
  }
  return {
    env,
    listeners,
    held: () => [...topics].filter(([, n]) => n > 0).map(([t]) => t),
    status: (next: boolean) => {
      up = next
      for (const l of listeners) l.status?.(next)
    },
    send: (m: unknown) => {
      for (const l of listeners) l.message?.(m as never)
    },
  }
}

const fakeApi = () => ({}) as Api

describe('acquireAdminSocket', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetAdminLive()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('holds the admin Start types and one listener for several pages, follows the status, and lets go after the grace period', () => {
    const qc = new QueryClient()
    const invalidate = vi.spyOn(qc, 'invalidateQueries')
    const c = fakeConnection()
    const api = fakeApi()
    const { sink, cache, k } = fakeSink()

    const leaveA = acquireAdminSocket(api, qc, sink, 1000, c.env)
    const leaveB = acquireAdminSocket(api, qc, sink, 1000, c.env)
    expect(c.listeners.size).toBe(1)
    expect(c.held()).toEqual([...ADMIN_TOPICS])

    c.status(true)
    expect(useAdminLiveStore.getState().socketUp).toBe(true)
    expect(invalidate).toHaveBeenCalled()
    c.send({ MessageType: 'Sessions', Data: [{ Id: 's1' }] })
    expect(cache.get(k(adminKeys.sessions()))).toEqual([{ Id: 's1' }])
    c.status(false)
    expect(useAdminLiveStore.getState().socketUp).toBe(false)

    leaveA()
    leaveB()
    vi.advanceTimersByTime(900)
    expect(c.held()).toEqual([...ADMIN_TOPICS])
    vi.advanceTimersByTime(200)
    expect(c.held()).toEqual([])
    expect(c.listeners.size).toBe(0)
  })

  it('starts up when the connection is already open (the viewer side opened it)', () => {
    const c = fakeConnection(true)
    const leave = acquireAdminSocket(fakeApi(), new QueryClient(), fakeSink().sink, 1000, c.env)
    expect(useAdminLiveStore.getState().socketUp).toBe(true)
    leave()
  })

  it('reads the people and library pages again after a gap, not on the first connect', () => {
    const qc = new QueryClient()
    const invalidate = vi.spyOn(qc, 'invalidateQueries')
    const c = fakeConnection()
    const leave = acquireAdminSocket(fakeApi(), qc, fakeSink().sink, 1000, c.env)
    const keys = () => invalidate.mock.calls.map((call) => JSON.stringify(call[0]?.queryKey))
    c.status(true)
    expect(keys()).not.toContain(JSON.stringify(liveTargets.people()[0]))
    invalidate.mockClear()
    c.status(false)
    c.status(true)
    expect(keys()).toContain(JSON.stringify(liveTargets.people()[0]))
    expect(keys()).toContain(JSON.stringify(liveTargets.libraries()[0]))
    leave()
  })

  it('starts clean when the socket comes up, and resets the store when the last page leaves', () => {
    const c = fakeConnection()
    useAdminLiveStore.setState({ restartRequired: true, serverState: 'restarting' })
    const leave = acquireAdminSocket(fakeApi(), new QueryClient(), fakeSink().sink, 1000, c.env)
    c.status(true)
    expect(useAdminLiveStore.getState()).toMatchObject({ socketUp: true, restartRequired: false, serverState: 'running' })
    useAdminLiveStore.setState({ restartRequired: true, serverState: 'shuttingDown' })
    leave()
    vi.advanceTimersByTime(1100)
    expect(useAdminLiveStore.getState()).toMatchObject({ socketUp: false, restartRequired: false, serverState: 'running' })
  })

  it('keeps the types when a page comes back inside the grace period (moving between admin pages)', () => {
    const c = fakeConnection()
    const api = fakeApi()
    const { sink } = fakeSink()
    const leave = acquireAdminSocket(api, new QueryClient(), sink, 1000, c.env)
    leave()
    vi.advanceTimersByTime(500)
    const again = acquireAdminSocket(api, new QueryClient(), sink, 1000, c.env)
    vi.advanceTimersByTime(5000)
    expect(c.held()).toEqual([...ADMIN_TOPICS])
    expect(c.listeners.size).toBe(1)
    again()
    vi.advanceTimersByTime(1100)
    expect(c.held()).toEqual([])
  })

  it('hears nothing more once it has left', () => {
    const c = fakeConnection()
    const { sink, cache } = fakeSink()
    const leave = acquireAdminSocket(fakeApi(), new QueryClient(), sink, 0, c.env)
    leave()
    vi.advanceTimersByTime(1)
    c.send({ MessageType: 'Sessions', Data: [{ Id: 's1' }] })
    expect(cache.size).toBe(0)
  })
})
