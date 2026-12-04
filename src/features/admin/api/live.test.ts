// Tests of the live layer: the message reducer, the polling fallback, and the ref-counted socket.
import type { Api } from '@jellyfin/sdk'
import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { acquireAdminSocket, ADMIN_SOCKET_TYPES } from './adminSocket'
import { adminKeys } from './keys'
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

  it('treats ActivityLogEntry as "refetch" and never reads its data', () => {
    const { sink, cache, invalidated, k } = fakeSink()
    applyLiveMessage(msg({ MessageType: 'ActivityLogEntry', Data: [] }), sink)
    expect(invalidated).toEqual([k(adminKeys.activityArea())])
    expect(cache.size).toBe(0)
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
    applyLiveMessage(msg({ MessageType: 'LibraryChanged', Data: {} }), sink)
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

describe('acquireAdminSocket', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useAdminLiveStore.setState({ socketUp: false })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  function fakeApi() {
    let listener: ((s: number | 'disconnected') => void) | null = null
    const unsubscribe = vi.fn()
    const service = {
      socketStatus: 'disconnected' as number | 'disconnected',
      onStatusChange: (l: (s: number | 'disconnected') => void) => {
        listener = l
        return () => {
          listener = null
        }
      },
    }
    const subscribe = vi.fn((_types: string[], _handler: (m: unknown) => void) => unsubscribe)
    const api = { subscribe, webSocket: service } as unknown as Api
    return { api, subscribe, unsubscribe, emit: (s: number | 'disconnected') => listener?.(s) }
  }

  it('opens once for several users, closes after the grace period, and follows the socket status', () => {
    const qc = new QueryClient()
    const invalidate = vi.spyOn(qc, 'invalidateQueries')
    const { api, subscribe, unsubscribe, emit } = fakeApi()
    const { sink } = fakeSink()

    const leaveA = acquireAdminSocket(api, qc, sink, 1000)
    const leaveB = acquireAdminSocket(api, qc, sink, 1000)
    expect(subscribe).toHaveBeenCalledTimes(1)
    expect(subscribe.mock.calls[0]?.[0]).toEqual([...ADMIN_SOCKET_TYPES])

    emit(1)
    expect(useAdminLiveStore.getState().socketUp).toBe(true)
    expect(invalidate).toHaveBeenCalled()
    emit('disconnected')
    expect(useAdminLiveStore.getState().socketUp).toBe(false)

    leaveA()
    leaveB()
    vi.advanceTimersByTime(900)
    expect(unsubscribe).not.toHaveBeenCalled()
    vi.advanceTimersByTime(200)
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('starts clean when the socket comes up, and resets the store when the last page leaves', () => {
    const qc = new QueryClient()
    const { api, emit } = fakeApi()
    const { sink } = fakeSink()
    useAdminLiveStore.setState({ restartRequired: true, serverState: 'restarting' })
    const leave = acquireAdminSocket(api, qc, sink, 1000)
    emit(1)
    expect(useAdminLiveStore.getState()).toMatchObject({ socketUp: true, restartRequired: false, serverState: 'running' })
    useAdminLiveStore.setState({ restartRequired: true, serverState: 'shuttingDown' })
    leave()
    vi.advanceTimersByTime(1100)
    expect(useAdminLiveStore.getState()).toMatchObject({ socketUp: false, restartRequired: false, serverState: 'running' })
    resetAdminLive()
  })

  it('stays open when a page comes back inside the grace period', () => {
    const qc = new QueryClient()
    const { api, subscribe, unsubscribe } = fakeApi()
    const { sink } = fakeSink()
    const leave = acquireAdminSocket(api, qc, sink, 1000)
    leave()
    vi.advanceTimersByTime(500)
    const again = acquireAdminSocket(api, qc, sink, 1000)
    vi.advanceTimersByTime(5000)
    expect(subscribe).toHaveBeenCalledTimes(1)
    expect(unsubscribe).not.toHaveBeenCalled()
    again()
    vi.advanceTimersByTime(1100)
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})
