// Ref-counted admin live connection: one WebSocket per browser for the signed-in user (one tab holds it, the others hear it), closed cleanly when the admin panel is left, feeding the reducer.
import type { Api } from '@jellyfin/sdk'
import type { QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSession } from '../../../api/session'
import { adminKeys } from './keys'
import { applyLiveMessage, queryClientSink, type LiveMessage, type LiveSink } from './liveReducer'
import { openLiveSocket, type LiveSocket, type LiveSocketOptions } from './liveSocket'
import { dispatchPower, resetAdminLive, setAdminLive } from './liveStore'

/**
 * The message types the admin panel listens to. The first three have a Start/Stop pair (liveSocket.ts sends them,
 * interval 0,1000); the others need no subscription message.
 */
export const ADMIN_SOCKET_TYPES = [
  'Sessions',
  'ScheduledTasksInfo',
  'ActivityLogEntry',
  'ScheduledTaskEnded',
  'RefreshProgress',
  'RestartRequired',
  'ServerRestarting',
  'ServerShuttingDown',
  'PackageInstalling',
  'PackageInstallationCompleted',
  'PackageInstallationFailed',
  'PackageInstallationCancelled',
  'PackageUninstalled',
] as const

/** Drop the socket this long after the last admin page left, so moving between pages does not reconnect. */
export const SOCKET_GRACE_MS = 1500

/** What the coordinator needs from the browser; tests pass their own. */
export interface LiveEnv {
  /** Web Locks (secure contexts): one tab of this browser holds the socket, the others listen to it. */
  locks?: Pick<LockManager, 'request'>
  channel?: (name: string) => Pick<BroadcastChannel, 'postMessage' | 'close' | 'addEventListener'>
  openSocket: (opts: LiveSocketOptions) => LiveSocket
  /** pagehide/pageshow, so a page that is going away closes its socket first. */
  window?: Pick<Window, 'addEventListener' | 'removeEventListener'>
}

function browserEnv(): LiveEnv {
  return {
    locks: typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : undefined,
    channel: typeof BroadcastChannel !== 'undefined' ? (name) => new BroadcastChannel(name) : undefined,
    openSocket: openLiveSocket,
    window: typeof window !== 'undefined' ? window : undefined,
  }
}

/** The /socket address the SDK would use (token as the ApiKey parameter), as ws:// or wss://. */
export function socketUrl(api: Api): string {
  return api.getUri('/socket', { ApiKey: api.accessToken }).replace(/^http/, 'ws')
}

type ChannelMessage = { kind: 'msg'; message: unknown } | { kind: 'status'; up: boolean } | { kind: 'hello' }

/**
 * One live connection for this tab. Every tab of a browser shares one device id, so to Jellyfin they are one session;
 * the lock makes sure only one of them has a socket open at a time (two sockets of one session that close together
 * can crash the server, see liveSocket.ts). The tab holding the lock passes every message on to the other tabs over a
 * BroadcastChannel; when it leaves, it closes its socket with the handshake first and only then hands the lock on.
 */
function connect(api: Api, qc: QueryClient, sink: LiveSink, key: string, env: LiveEnv): () => void {
  const name = `wholphin-admin-socket:${key}`
  const channel = env.channel?.(name) ?? null
  let leading = false
  let leaderUp = false
  let leave: () => void = () => {}
  const left = new Promise<void>((r) => (leave = r))
  const abort = new AbortController()

  const refetchAll = () => {
    // The server pushes only on change, so after a (re)connect everything is read again over HTTP.
    for (const k of [adminKeys.sessions(), adminKeys.tasks(), adminKeys.activityArea(), adminKeys.systemInfo()]) {
      void qc.invalidateQueries({ queryKey: k })
    }
  }
  // after this tab left, nothing more reaches its store (the socket may still be closing)
  let active = true
  const onStatus = (up: boolean) => {
    if (!active) return
    // A socket that comes (back) up starts from a clean state: the refetch below is the truth about a pending restart.
    setAdminLive(up ? { socketUp: true, restartRequired: false } : { socketUp: false })
    if (up) dispatchPower({ type: 'socketUp' })
    if (up) refetchAll()
  }
  const apply = (message: unknown) => active && applyLiveMessage(message as LiveMessage, sink)

  channel?.addEventListener('message', (event: MessageEvent<ChannelMessage>) => {
    const d = event.data
    if (leading) {
      if (d.kind === 'hello') channel.postMessage({ kind: 'status', up: leaderUp } satisfies ChannelMessage)
      return
    }
    if (d.kind === 'msg') apply(d.message)
    else if (d.kind === 'status') onStatus(d.up)
  })

  let stopSocket: (() => void) | null = null
  const lead = async () => {
    leading = true
    if (!active) return channel?.close()
    const socket = env.openSocket({
      url: socketUrl(api),
      types: ADMIN_SOCKET_TYPES,
      onMessage: (message) => {
        apply(message)
        channel?.postMessage({ kind: 'msg', message } satisfies ChannelMessage)
      },
      onStatus: (up) => {
        leaderUp = up
        onStatus(up)
        channel?.postMessage({ kind: 'status', up } satisfies ChannelMessage)
      },
    })
    stopSocket = () => void socket.stop()
    await left
    // the lock is handed on only after this socket has closed, so two never overlap
    await socket.stop()
    channel?.close()
  }

  setAdminLive({ socketUp: false })
  if (env.locks) {
    channel?.postMessage({ kind: 'hello' } satisfies ChannelMessage)
    env.locks.request(name, { signal: abort.signal }, lead).catch(() => {
      // aborted while waiting for the lock: this tab left before it was its turn
      channel?.close()
    })
  } else {
    // no Web Locks (an insecure http:// address): this tab keeps its own socket
    void lead()
  }

  return () => {
    active = false
    abort.abort()
    // close right here, not a tick later: on pagehide the page may be gone by then
    stopSocket?.()
    leave()
    if (!leading) channel?.close()
    resetAdminLive()
  }
}

interface Entry {
  count: number
  release: (() => void) | null
  graceTimer: ReturnType<typeof setTimeout> | null
  /** The page went into the back/forward cache with the admin open; reconnect when it comes back. */
  hidden: boolean
  onPageHide: () => void
  onPageShow: (event: Event) => void
}
const entries = new WeakMap<Api, Entry>()

/**
 * Opens the live connection for `api` (or joins the open one) and returns the function that leaves it.
 * The connection closes `graceMs` after the last one left, and at once when the page is hidden for good (pagehide).
 */
export function acquireAdminSocket(
  api: Api,
  qc: QueryClient,
  key: string,
  sink: LiveSink = queryClientSink(qc, setAdminLive, (state, at) => dispatchPower({ type: 'set', state, at })),
  graceMs: number = SOCKET_GRACE_MS,
  env: LiveEnv = browserEnv(),
): () => void {
  let entry = entries.get(api)
  if (!entry) {
    const created: Entry = {
      count: 0,
      release: null,
      graceTimer: null,
      hidden: false,
      onPageHide: () => {
        created.release?.()
        created.release = null
        created.hidden = true
      },
      onPageShow: (event) => {
        if (!(event as PageTransitionEvent).persisted || !created.hidden) return
        created.hidden = false
        if (created.count > 0 && !created.release) created.release = connect(api, qc, sink, key, env)
      },
    }
    entry = created
    entries.set(api, entry)
  }
  const e = entry
  if (e.graceTimer) {
    clearTimeout(e.graceTimer)
    e.graceTimer = null
  }
  e.count += 1
  if (e.count === 1) {
    env.window?.addEventListener('pagehide', e.onPageHide)
    env.window?.addEventListener('pageshow', e.onPageShow)
  }
  if (!e.release) e.release = connect(api, qc, sink, key, env)
  let done = false
  return () => {
    if (done) return
    done = true
    e.count -= 1
    if (e.count > 0) return
    e.graceTimer = setTimeout(() => {
      e.graceTimer = null
      if (e.count === 0) {
        e.release?.()
        e.release = null
        e.hidden = false
        env.window?.removeEventListener('pagehide', e.onPageHide)
        env.window?.removeEventListener('pageshow', e.onPageShow)
      }
    }, graceMs)
  }
}

/**
 * Keeps the live connection open while the calling component is mounted (mount it once, in the admin layout).
 * Sign-out and user change unmount or change the session, which leaves the connection; a 401 on any HTTP call signs
 * the user out through the app's global handler, which does the same.
 */
export function useAdminLive(): void {
  const session = useSession()
  const qc = useQueryClient()
  const api = session?.api
  const key = session ? `${session.server.id}:${session.user.id}` : ''
  useEffect(() => {
    if (!api) return
    return acquireAdminSocket(api, qc, key)
  }, [api, qc, key])
}
