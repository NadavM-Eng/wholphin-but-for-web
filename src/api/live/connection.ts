// The app's live connection to Jellyfin: one WebSocket per browser for the signed-in user (one tab holds it, the others hear it), open while the app is in use, closed with the handshake on sign-out.
//
// Every tab of a browser shares one device id, so to Jellyfin they are one session, and two sockets of one session
// that close together can crash the server (see socket.ts). A Web Lock lets only one tab hold a socket; it passes the
// messages on to the other tabs over a BroadcastChannel and hands the lock on only after its socket has closed.
// The lock is one per browser, not per user: Jellyfin keys a session by app and device, whoever is signed in.
import type { Api } from '@jellyfin/sdk'
import { useSyncExternalStore } from 'react'
import { useSessionStore } from '../../stores/session'
import { openLiveSocket, type LiveSocket, type LiveSocketOptions } from './socket'

export interface LiveMessage {
  MessageType?: string
  Data?: unknown
}

export interface LiveListener {
  message?: (message: LiveMessage) => void
  /** The socket (this tab's or the holding tab's) went up or down. */
  status?: (up: boolean) => void
}

/** A tab hidden this long lets go of the connection (upstream closes its socket when the app is paused). */
export const HIDDEN_RELEASE_MS = 5 * 60_000
const LOCK_NAME = 'wholphin-socket'

/** What the connection needs from the browser; tests pass their own. */
export interface LiveEnv {
  locks?: Pick<LockManager, 'request'>
  channel?: (name: string) => Pick<BroadcastChannel, 'postMessage' | 'close' | 'addEventListener'>
  openSocket: (opts: LiveSocketOptions) => LiveSocket
  window?: Pick<Window, 'addEventListener' | 'removeEventListener'>
  document?: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>
  setTimeout: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>
  clearTimeout: (t: ReturnType<typeof setTimeout>) => void
}

function browserEnv(): LiveEnv {
  return {
    locks: typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : undefined,
    channel: typeof BroadcastChannel !== 'undefined' ? (name) => new BroadcastChannel(name) : undefined,
    openSocket: openLiveSocket,
    window: typeof window !== 'undefined' ? window : undefined,
    document: typeof document !== 'undefined' ? document : undefined,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
  }
}

/** The /socket address the SDK would use (token as the ApiKey parameter), as ws:// or wss://. */
export function socketUrl(api: Api): string {
  return api.getUri('/socket', { ApiKey: api.accessToken }).replace(/^http/, 'ws')
}

type ChannelMessage =
  | { kind: 'msg'; message: LiveMessage }
  | { kind: 'status'; up: boolean }
  | { kind: 'topics'; tab: string; topics: string[] }
  | { kind: 'bye'; tab: string }
  /** A new holder asks the other tabs which Start/Stop types they want. */
  | { kind: 'who' }

// ---- this tab's listeners, wanted topics and status ----

const listeners = new Set<LiveListener>()
const topicCounts = new Map<string, number>()
let up = false
const upListeners = new Set<() => void>()

function setUp(next: boolean) {
  if (up === next) return
  up = next
  for (const l of listeners) l.status?.(next)
  for (const l of upListeners) l()
}
function dispatch(message: LiveMessage) {
  for (const l of listeners) l.message?.(message)
}
const myTopics = () => [...topicCounts.keys()]

/** Hears every live message and up/down change of the signed-in user's connection. Returns the unsubscribe. */
export function subscribeLive(listener: LiveListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** True while the live connection is up. */
export function useLiveUp(): boolean {
  return useSyncExternalStore(
    (l) => {
      upListeners.add(l)
      return () => upListeners.delete(l)
    },
    () => up,
  )
}

export function isLiveUp(): boolean {
  return up
}

// ---- one connection (for one signed-in user) ----

interface Connection {
  key: string
  api: Api
  /** Leaves: closes the socket (if this tab holds it) with the handshake, then lets the lock go. */
  release: () => void
  topicsChanged: () => void
}

function connect(api: Api, key: string, env: LiveEnv): Connection {
  const tab = Math.random().toString(36).slice(2)
  const channel = env.channel?.(`${LOCK_NAME}:${key}`) ?? null
  let active = true
  let leading = false
  let leaderUp = false
  let socket: LiveSocket | null = null
  /** The other tabs' wanted Start/Stop types (only the holder keeps this). */
  const others = new Map<string, string[]>()
  let leave: () => void = () => {}
  const left = new Promise<void>((r) => (leave = r))
  const abort = new AbortController()

  const union = () => [...new Set([...myTopics(), ...[...others.values()].flat()])]
  const post = (m: ChannelMessage) => channel?.postMessage(m)

  channel?.addEventListener('message', (event: MessageEvent<ChannelMessage>) => {
    if (!active) return
    const d = event.data
    if (leading) {
      if (d.kind === 'topics') {
        others.set(d.tab, d.topics)
        socket?.setStarted(union())
        post({ kind: 'status', up: leaderUp })
      } else if (d.kind === 'bye') {
        others.delete(d.tab)
        socket?.setStarted(union())
      }
      return
    }
    if (d.kind === 'msg') dispatch(d.message)
    else if (d.kind === 'status') setUp(d.up)
    else if (d.kind === 'who') post({ kind: 'topics', tab, topics: myTopics() })
  })

  const lead = async () => {
    leading = true
    if (!active) return channel?.close()
    socket = env.openSocket({
      url: socketUrl(api),
      types: union(),
      onMessage: (message) => {
        if (active) dispatch(message)
        post({ kind: 'msg', message })
      },
      onStatus: (isUp) => {
        leaderUp = isUp
        if (active) setUp(isUp)
        post({ kind: 'status', up: isUp })
      },
    })
    post({ kind: 'who' })
    await left
    // the lock is handed on only after this socket has closed, so two never overlap
    await socket.stop()
    channel?.close()
  }

  if (env.locks) {
    // a waiting tab says what it wants, so the holder starts it now
    post({ kind: 'topics', tab, topics: myTopics() })
    env.locks.request(LOCK_NAME, { signal: abort.signal }, lead).catch(() => {
      // aborted while waiting: this tab left before its turn
      channel?.close()
    })
  } else {
    // No Web Locks (an insecure http:// address): tabs cannot agree on one socket, so a socket opens only while a
    // page asks for Start/Stop types (the admin panel), as the admin panel did before; viewers rely on refresh on return.
    if (myTopics().length) void lead()
  }

  return {
    key,
    api,
    topicsChanged: () => {
      if (!active) return
      if (leading) socket?.setStarted(union())
      else if (env.locks) post({ kind: 'topics', tab, topics: myTopics() })
      else if (myTopics().length) void lead()
    },
    release: () => {
      if (!active) return
      active = false
      abort.abort()
      // close right here, not a tick later: on pagehide the page may be gone by then
      if (socket) void socket.stop()
      leave()
      if (!leading) {
        post({ kind: 'bye', tab })
        channel?.close()
      }
      setUp(false)
    },
  }
}

// ---- the app-wide lifecycle: signed in, tab in use, page kept ----

let env: LiveEnv | null = null
let conn: Connection | null = null
let hiddenTimer: ReturnType<typeof setTimeout> | null = null
let pageGone = false
let hiddenTooLong = false

function wanted(): { api: Api; key: string } | null {
  const cur = useSessionStore.getState().current
  if (!cur || pageGone || hiddenTooLong) return null
  return { api: cur.api, key: `${cur.server.id}:${cur.user.id}` }
}

function sync() {
  if (!env) return
  const want = wanted()
  if (conn && (!want || want.api !== conn.api)) {
    conn.release()
    conn = null
  }
  if (!conn && want) conn = connect(want.api, want.key, env)
}

/**
 * Starts following the session: the connection opens once someone is signed in, closes on sign-out or user change,
 * when the page is put away (pagehide), and after the tab has been hidden for `HIDDEN_RELEASE_MS`.
 */
export function installLiveConnection(custom?: Partial<LiveEnv>): () => void {
  if (env) return () => {}
  const e: LiveEnv = { ...browserEnv(), ...custom }
  env = e
  const unsubscribe = useSessionStore.subscribe((s, prev) => {
    if (s.current?.api !== prev.current?.api) sync()
  })
  const onVisibility = () => {
    if (hiddenTimer) e.clearTimeout(hiddenTimer)
    hiddenTimer = null
    if (e.document?.visibilityState === 'hidden') {
      hiddenTimer = e.setTimeout(() => {
        hiddenTooLong = true
        sync()
      }, HIDDEN_RELEASE_MS)
    } else if (hiddenTooLong) {
      hiddenTooLong = false
      sync()
    }
  }
  const onPageHide = () => {
    pageGone = true
    sync()
  }
  const onPageShow = (event: Event) => {
    if (!(event as PageTransitionEvent).persisted) return
    pageGone = false
    sync()
  }
  e.document?.addEventListener('visibilitychange', onVisibility)
  e.window?.addEventListener('pagehide', onPageHide)
  e.window?.addEventListener('pageshow', onPageShow)
  sync()
  return () => {
    unsubscribe()
    e.document?.removeEventListener('visibilitychange', onVisibility)
    e.window?.removeEventListener('pagehide', onPageHide)
    e.window?.removeEventListener('pageshow', onPageShow)
    if (hiddenTimer) e.clearTimeout(hiddenTimer)
    hiddenTimer = null
    conn?.release()
    conn = null
    env = null
    pageGone = hiddenTooLong = false
  }
}

/**
 * Asks the server to push the given Start/Stop types (Sessions, ScheduledTasksInfo, ActivityLogEntry) while held;
 * ref-counted, and shared with the other tabs through the holder. Returns the release.
 */
export function acquireLiveTopics(types: readonly string[]): () => void {
  for (const t of types) topicCounts.set(t, (topicCounts.get(t) ?? 0) + 1)
  conn?.topicsChanged()
  let done = false
  return () => {
    if (done) return
    done = true
    for (const t of types) {
      const n = (topicCounts.get(t) ?? 1) - 1
      if (n > 0) topicCounts.set(t, n)
      else topicCounts.delete(t)
    }
    conn?.topicsChanged()
  }
}
