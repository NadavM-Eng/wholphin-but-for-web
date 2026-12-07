// Tests of the live layer: the message reducer, the polling fallback, and the ref-counted socket shared by the tabs of one browser.
import type { Api } from '@jellyfin/sdk'
import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { acquireAdminSocket, ADMIN_SOCKET_TYPES, type LiveEnv } from './adminSocket'
import { adminKeys } from './keys'
import { activeSessions, applyLiveMessage, type LiveMessage, type LiveSink } from './liveReducer'
import type { LiveSocket, LiveSocketOptions } from './liveSocket'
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

/** A pretend browser: Web Locks (first come, first served), BroadcastChannels between its tabs, and the sockets each tab opens. */
function fakeBrowser(withLocks = true) {
  type Waiter = { name: string; cb: () => Promise<unknown>; resolve: (v: unknown) => void; reject: (e: unknown) => void }
  const queue: Waiter[] = []
  const held = new Set<string>()
  const pump = (name: string) => {
    if (held.has(name)) return
    const i = queue.findIndex((q) => q.name === name)
    if (i < 0) return
    const [w] = queue.splice(i, 1)
    held.add(name)
    void w!.cb().then((v) => {
      held.delete(name)
      w!.resolve(v)
      pump(name)
    })
  }
  const locks = {
    request: (name: string, opts: { signal?: AbortSignal }, cb: () => Promise<unknown>) =>
      new Promise((resolve, reject) => {
        const w: Waiter = { name, cb, resolve, reject }
        opts.signal?.addEventListener('abort', () => {
          const i = queue.indexOf(w)
          if (i >= 0) {
            queue.splice(i, 1)
            reject(new DOMException('aborted', 'AbortError'))
          }
        })
        queue.push(w)
        pump(name)
      }),
  }
  type Chan = { name: string; open: boolean; listeners: ((e: { data: unknown }) => void)[] }
  const chans: Chan[] = []
  const channel = (name: string) => {
    const c: Chan = { name, open: true, listeners: [] }
    chans.push(c)
    return {
      postMessage: (data: unknown) => {
        for (const o of chans) if (o !== c && o.open && o.name === name) queueMicrotask(() => o.open && o.listeners.forEach((l) => l({ data })))
      },
      close: () => void (c.open = false),
      addEventListener: (_t: string, l: (e: { data: unknown }) => void) => void c.listeners.push(l),
    }
  }
  interface Sock {
    opts: LiveSocketOptions
    stopped: boolean
    closed: boolean
    finishClose: () => void
  }
  const sockets: Sock[] = []
  const openSocket = (opts: LiveSocketOptions): LiveSocket => {
    let finish: () => void = () => {}
    const done = new Promise<void>((r) => (finish = r))
    const s: Sock = { opts, stopped: false, closed: false, finishClose: () => finish() }
    void done.then(() => (s.closed = true))
    sockets.push(s)
    return {
      opened: 1,
      stop: () => {
        s.stopped = true
        return done
      },
    }
  }
  /** Sockets that are open or still closing: never more than one per browser. */
  const live = () => sockets.filter((s) => !s.closed)
  const tab = () => {
    const listeners = new Map<string, (e: Event) => void>()
    const win = {
      addEventListener: (t: string, l: (e: Event) => void) => void listeners.set(t, l),
      removeEventListener: (t: string) => void listeners.delete(t),
    }
    const env: LiveEnv = {
      locks: withLocks ? (locks as unknown as LiveEnv['locks']) : undefined,
      channel: channel as unknown as LiveEnv['channel'],
      openSocket,
      window: win as unknown as LiveEnv['window'],
    }
    return { env, fire: (t: string, persisted = false) => listeners.get(t)?.(Object.assign(new Event(t), { persisted })) }
  }
  return { tab, sockets, live }
}

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

function fakeApi(n = 1) {
  return { getUri: (path: string, p: { ApiKey: string }) => `http://server.invalid${path}?ApiKey=${p.ApiKey}`, accessToken: `token${n}` } as unknown as Api
}

describe('acquireAdminSocket', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetAdminLive()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('opens one socket for several pages, follows its status, and closes it after the grace period', async () => {
    const qc = new QueryClient()
    const invalidate = vi.spyOn(qc, 'invalidateQueries')
    const b = fakeBrowser()
    const { env } = b.tab()
    const api = fakeApi()
    const { sink } = fakeSink()

    const leaveA = acquireAdminSocket(api, qc, 'srv:usr', sink, 1000, env)
    const leaveB = acquireAdminSocket(api, qc, 'srv:usr', sink, 1000, env)
    await flush()
    expect(b.sockets).toHaveLength(1)
    expect(b.sockets[0]!.opts.url).toBe('ws://server.invalid/socket?ApiKey=token1')
    expect(b.sockets[0]!.opts.types).toEqual([...ADMIN_SOCKET_TYPES])

    b.sockets[0]!.opts.onStatus(true)
    expect(useAdminLiveStore.getState().socketUp).toBe(true)
    expect(invalidate).toHaveBeenCalled()
    b.sockets[0]!.opts.onStatus(false)
    expect(useAdminLiveStore.getState().socketUp).toBe(false)

    leaveA()
    leaveB()
    vi.advanceTimersByTime(900)
    expect(b.sockets[0]!.stopped).toBe(false)
    vi.advanceTimersByTime(200)
    expect(b.sockets[0]!.stopped).toBe(true)
  })

  it('starts clean when the socket comes up, and resets the store when the last page leaves', async () => {
    const qc = new QueryClient()
    const b = fakeBrowser()
    const { sink } = fakeSink()
    useAdminLiveStore.setState({ restartRequired: true, serverState: 'restarting' })
    const leave = acquireAdminSocket(fakeApi(), qc, 'k', sink, 1000, b.tab().env)
    await flush()
    b.sockets[0]!.opts.onStatus(true)
    expect(useAdminLiveStore.getState()).toMatchObject({ socketUp: true, restartRequired: false, serverState: 'running' })
    useAdminLiveStore.setState({ restartRequired: true, serverState: 'shuttingDown' })
    leave()
    vi.advanceTimersByTime(1100)
    expect(useAdminLiveStore.getState()).toMatchObject({ socketUp: false, restartRequired: false, serverState: 'running' })
  })

  it('stays open when a page comes back inside the grace period (moving between admin pages)', async () => {
    const qc = new QueryClient()
    const b = fakeBrowser()
    const { env } = b.tab()
    const api = fakeApi()
    const { sink } = fakeSink()
    const leave = acquireAdminSocket(api, qc, 'k', sink, 1000, env)
    leave()
    vi.advanceTimersByTime(500)
    const again = acquireAdminSocket(api, qc, 'k', sink, 1000, env)
    vi.advanceTimersByTime(5000)
    await flush()
    expect(b.sockets).toHaveLength(1)
    expect(b.sockets[0]!.stopped).toBe(false)
    again()
    vi.advanceTimersByTime(1100)
    expect(b.sockets[0]!.stopped).toBe(true)
  })

  it('two tabs of one browser (one Jellyfin session) share one socket, and the second opens only after the first has closed', async () => {
    const b = fakeBrowser()
    const one = b.tab()
    const two = b.tab()
    const sinkOne = fakeSink()
    const sinkTwo = fakeSink()
    const leaveOne = acquireAdminSocket(fakeApi(1), new QueryClient(), 'srv:usr', sinkOne.sink, 1000, one.env)
    await flush()
    acquireAdminSocket(fakeApi(2), new QueryClient(), 'srv:usr', sinkTwo.sink, 1000, two.env)
    await flush()
    expect(b.sockets).toHaveLength(1)

    // the second tab hears what the first one's socket receives
    b.sockets[0]!.opts.onStatus(true)
    b.sockets[0]!.opts.onMessage({ MessageType: 'RestartRequired' })
    await flush()
    expect(sinkOne.flags).toMatchObject({ restartRequired: true })
    expect(sinkTwo.flags).toMatchObject({ restartRequired: true })

    // the first tab leaves: its socket closes, and nothing new opens until that close has finished
    leaveOne()
    vi.advanceTimersByTime(1100)
    await flush()
    expect(b.sockets[0]!.stopped).toBe(true)
    expect(b.sockets).toHaveLength(1)
    b.sockets[0]!.finishClose()
    await flush()
    expect(b.sockets).toHaveLength(2)
    expect(b.live()).toHaveLength(1)
    expect(b.sockets[1]!.opts.url).toContain('token2')
  })

  it('a tab that leaves before its turn never opens a socket', async () => {
    const b = fakeBrowser()
    const leaveOne = acquireAdminSocket(fakeApi(1), new QueryClient(), 'k', fakeSink().sink, 1000, b.tab().env)
    const leaveTwo = acquireAdminSocket(fakeApi(2), new QueryClient(), 'k', fakeSink().sink, 1000, b.tab().env)
    await flush()
    leaveTwo()
    vi.advanceTimersByTime(1100)
    leaveOne()
    vi.advanceTimersByTime(1100)
    b.sockets[0]!.finishClose()
    await flush()
    expect(b.sockets).toHaveLength(1)
  })

  it('closes the socket at once when the page is hidden for good, and reopens it when the page comes back from the cache', async () => {
    const b = fakeBrowser()
    const t = b.tab()
    acquireAdminSocket(fakeApi(), new QueryClient(), 'k', fakeSink().sink, 1000, t.env)
    await flush()
    t.fire('pagehide')
    expect(b.sockets[0]!.stopped).toBe(true)
    b.sockets[0]!.finishClose()
    t.fire('pageshow', true)
    await flush()
    expect(b.sockets).toHaveLength(2)
    expect(b.live()).toHaveLength(1)
  })

  it('without Web Locks (an http:// address) each tab keeps its own socket', async () => {
    const b = fakeBrowser(false)
    acquireAdminSocket(fakeApi(1), new QueryClient(), 'k', fakeSink().sink, 1000, b.tab().env)
    acquireAdminSocket(fakeApi(2), new QueryClient(), 'k', fakeSink().sink, 1000, b.tab().env)
    await flush()
    expect(b.sockets).toHaveLength(2)
  })
})
