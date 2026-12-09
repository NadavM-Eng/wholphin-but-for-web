// Tests for the app's live connection: one socket per browser, opened for the signed-in user, shared with the other tabs, let go on sign-out, hidden tab and pagehide.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '../../stores/session'
import { acquireLiveTopics, HIDDEN_RELEASE_MS, installLiveConnection, isLiveUp, subscribeLive, type LiveEnv, type LiveMessage } from './connection'
import type { LiveSocketOptions } from './socket'

type Msg = Record<string, unknown>

/** BroadcastChannel between "tabs": a message reaches every other channel of the same name. */
function bus() {
  const channels: { name: string; listeners: ((e: { data: Msg }) => void)[]; closed: boolean }[] = []
  const posted: Msg[] = []
  const make = (name: string) => {
    const c = { name, listeners: [] as ((e: { data: Msg }) => void)[], closed: false }
    channels.push(c)
    return {
      postMessage: (data: Msg) => {
        posted.push(data)
        for (const o of channels) if (o !== c && o.name === name && !o.closed) for (const l of o.listeners) l({ data })
      },
      close: () => void (c.closed = true),
      addEventListener: (_: string, l: (e: { data: Msg }) => void) => void c.listeners.push(l),
    }
  }
  /** Another tab's channel. */
  const other = (name: string) => make(name)
  return { make, other, posted }
}

/** A Web Lock that may be held by another tab first. */
function lock() {
  let holder: Promise<void> = Promise.resolve()
  let releaseOther: () => void = () => {}
  return {
    holdByOtherTab: () => {
      holder = new Promise<void>((r) => (releaseOther = r))
    },
    releaseOther: () => releaseOther(),
    request: ((_: string, opts: { signal?: AbortSignal }, cb: () => Promise<void>) => {
      const run = holder.then(() => {
        if (opts.signal?.aborted) throw new Error('aborted')
        return cb()
      })
      holder = run.catch(() => {})
      return run
    }) as unknown as LockManager['request'],
  }
}

function fakeSockets() {
  const opened: { opts: LiveSocketOptions; started: string[][]; stopped: boolean }[] = []
  const openSocket = (opts: LiveSocketOptions) => {
    const s = { opts, started: [[...opts.types]], stopped: false }
    opened.push(s)
    return {
      opened: 1,
      setStarted: (types: readonly string[]) => void s.started.push([...types]),
      stop: () => {
        s.stopped = true
        opts.onStatus(false)
        return Promise.resolve()
      },
    }
  }
  return { opened, openSocket }
}

const api = (token: string) => ({ accessToken: token, getUri: (p: string, q: Record<string, string>) => `https://jf.test${p}?ApiKey=${q.ApiKey}` }) as never

function signIn(token = 'tok', user = 'u1') {
  useSessionStore.setState({
    current: { server: { id: 's1', name: 's', url: 'https://jf.test', version: '10.11', lastUsed: 0 }, user: { id: user, serverId: 's1', name: user, accessToken: token, primaryImageTag: null, pin: null, requireLogin: false, lastUsed: 0 }, userDto: { Id: user }, api: api(token) },
  } as never)
}

let visibility: DocumentVisibilityState = 'visible'
const docListeners: (() => void)[] = []
const winListeners = new Map<string, ((e: Event) => void)[]>()
let uninstall: () => void = () => {}

function install(extra: Partial<LiveEnv> = {}) {
  const b = bus()
  const l = lock()
  const s = fakeSockets()
  uninstall = installLiveConnection({
    locks: l,
    channel: b.make as never,
    openSocket: s.openSocket,
    document: { get visibilityState() { return visibility }, addEventListener: (_: string, f: () => void) => void docListeners.push(f), removeEventListener: () => {} } as never,
    window: { addEventListener: (t: string, f: (e: Event) => void) => void winListeners.set(t, [...(winListeners.get(t) ?? []), f]), removeEventListener: () => {} } as never,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
    ...extra,
  })
  return { b, l, s }
}

beforeEach(() => {
  vi.useFakeTimers()
  visibility = 'visible'
  docListeners.length = 0
  winListeners.clear()
  useSessionStore.setState({ current: null } as never)
})

afterEach(() => {
  uninstall()
  vi.useRealTimers()
})

describe('live connection', () => {
  it('opens one socket with the token once signed in, passes messages to listeners, and closes on sign-out', async () => {
    const { s } = install()
    const got: LiveMessage[] = []
    const off = subscribeLive({ message: (m) => void got.push(m) })
    expect(s.opened).toHaveLength(0)
    signIn()
    await vi.advanceTimersByTimeAsync(0)
    expect(s.opened).toHaveLength(1)
    expect(s.opened[0].opts.url).toBe('wss://jf.test/socket?ApiKey=tok')
    s.opened[0].opts.onStatus(true)
    expect(isLiveUp()).toBe(true)
    s.opened[0].opts.onMessage({ MessageType: 'UserDataChanged', Data: {} })
    expect(got).toEqual([{ MessageType: 'UserDataChanged', Data: {} }])
    useSessionStore.setState({ current: null } as never)
    expect(s.opened[0].stopped).toBe(true)
    expect(isLiveUp()).toBe(false)
    off()
  })

  it('a user change closes the old socket before the new one may open (one lock for the browser)', async () => {
    const { s } = install()
    signIn('a', 'u1')
    await vi.advanceTimersByTimeAsync(0)
    signIn('b', 'u2')
    await vi.advanceTimersByTimeAsync(0)
    expect(s.opened.map((o) => [o.opts.url.endsWith('=a'), o.stopped])).toEqual([
      [true, true],
      [false, false],
    ])
  })

  it('Start/Stop types follow what pages hold', async () => {
    const { s } = install()
    signIn()
    await vi.advanceTimersByTimeAsync(0)
    const release = acquireLiveTopics(['Sessions', 'ActivityLogEntry'])
    const again = acquireLiveTopics(['Sessions'])
    release()
    expect(s.opened[0].started.at(-1)).toEqual(['Sessions'])
    again()
    expect(s.opened[0].started.at(-1)).toEqual([])
  })

  it('lets go after the tab was hidden for a while, and comes back when shown', async () => {
    const { s } = install()
    signIn()
    await vi.advanceTimersByTimeAsync(0)
    visibility = 'hidden'
    for (const f of docListeners) f()
    await vi.advanceTimersByTimeAsync(HIDDEN_RELEASE_MS - 1)
    expect(s.opened[0].stopped).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(s.opened[0].stopped).toBe(true)
    visibility = 'visible'
    for (const f of docListeners) f()
    await vi.advanceTimersByTimeAsync(0)
    expect(s.opened).toHaveLength(2)
  })

  it('closes on pagehide', async () => {
    const { s } = install()
    signIn()
    await vi.advanceTimersByTimeAsync(0)
    for (const f of winListeners.get('pagehide') ?? []) f(new Event('pagehide'))
    expect(s.opened[0].stopped).toBe(true)
  })

  it('a tab that waits for the lock opens no socket and hears the holding tab instead', async () => {
    const { b, l, s } = install()
    l.holdByOtherTab()
    const holder = b.other('wholphin-socket:s1:u1')
    const got: LiveMessage[] = []
    const status: boolean[] = []
    const off = subscribeLive({ message: (m) => void got.push(m), status: (u) => void status.push(u) })
    signIn('tok', 'u1')
    await vi.advanceTimersByTimeAsync(0)
    expect(s.opened).toHaveLength(0)
    holder.postMessage({ kind: 'status', up: true })
    holder.postMessage({ kind: 'msg', message: { MessageType: 'LibraryChanged' } })
    expect(status).toEqual([true])
    expect(got).toEqual([{ MessageType: 'LibraryChanged' }])
    // the holder leaves: this tab takes over with a socket of its own
    l.releaseOther()
    await vi.advanceTimersByTimeAsync(0)
    expect(s.opened).toHaveLength(1)
    off()
  })
})
