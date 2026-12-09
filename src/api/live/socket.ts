// The app's one Jellyfin WebSocket: keep-alive, Start/Stop messages that can change while it is open, one reconnect at a time, and a close that always completes the handshake before anything opens again.
//
// Why not the SDK's own WebSocketService: it closes without waiting for the close to finish, and a second subscribe
// while a reconnect is pending opens a second socket. Two sockets of one Jellyfin session closing on two server
// threads at once crash Jellyfin 10.11/12 (WebSocketController.DisposeAsync disposes its lock while the other close
// still uses it; jellyfin/jellyfin issues 16457 and 18053), so this file never lets a second socket exist.

/** Message types that need a Start message (and a Stop on the way out); the same pairs and interval as the SDK. */
const STARTED = { Sessions: 'Sessions', ScheduledTasksInfo: 'ScheduledTasksInfo', ActivityLogEntry: 'ActivityLogEntry' } as const
const START_INTERVAL = '0,1000'

export const RECONNECT_FIRST_MS = 1000
export const RECONNECT_FACTOR = 1.5
export const RECONNECT_MAX_MS = 5 * 60_000
/** How long stop() waits for the server's half of the close handshake before giving up on it. */
export const CLOSE_WAIT_MS = 3000
/** Normal closure. */
const CLOSE_NORMAL = 1000

export interface LiveSocketOptions {
  /** ws:// or wss:// address of /socket with the access token. */
  url: string
  /** The message types to start (the others need no subscription message); `setStarted` changes them later. */
  types: readonly string[]
  onMessage: (message: { MessageType?: string; Data?: unknown }) => void
  onStatus: (up: boolean) => void
  /** For tests. */
  createSocket?: (url: string) => WebSocket
}

export interface LiveSocket {
  /** Stops reconnecting, sends the Stop messages and closes with the handshake; resolves once the socket is closed. */
  stop: () => Promise<void>
  /** Sends Start for newly wanted types and Stop for dropped ones (at once if open; on the next open otherwise). */
  setStarted: (types: readonly string[]) => void
  /** How many sockets this connection has opened so far (tests and the probe read it). */
  readonly opened: number
}

export function reconnectDelay(attempt: number): number {
  return Math.min(RECONNECT_FIRST_MS * RECONNECT_FACTOR ** Math.max(0, attempt - 1), RECONNECT_MAX_MS)
}

export function openLiveSocket(opts: LiveSocketOptions): LiveSocket {
  const create = opts.createSocket ?? ((url: string) => new WebSocket(url))
  let socket: WebSocket | null = null
  let stopped = false
  let attempts = 0
  let opened = 0
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let keepAliveTimer: ReturnType<typeof setInterval> | null = null
  let closed: Promise<void> = Promise.resolve()

  const send = (s: WebSocket, message: object) => {
    if (s.readyState === WebSocket.OPEN) s.send(JSON.stringify(message))
  }
  const clearKeepAlive = () => {
    if (keepAliveTimer) clearInterval(keepAliveTimer)
    keepAliveTimer = null
  }
  const startable = (types: readonly string[]) => types.filter((t, i) => t in STARTED && types.indexOf(t) === i)
  let started = startable(opts.types)

  const start = () => {
    // only ever one socket: a new one is created after the previous one has fired 'close'
    if (stopped || socket) return
    const s = create(opts.url)
    socket = s
    opened += 1
    let resolveClosed: () => void = () => {}
    closed = new Promise<void>((r) => (resolveClosed = r))
    s.addEventListener('open', () => {
      // stopped while connecting: close now that a clean close is possible (closing a connecting socket cuts it)
      if (stopped) return s.close(CLOSE_NORMAL)
      attempts = 0
      for (const t of started) send(s, { MessageType: `${t}Start`, Data: START_INTERVAL })
      opts.onStatus(true)
    })
    s.addEventListener('message', (event: MessageEvent) => {
      let data: { MessageType?: string; Data?: unknown }
      try {
        data = JSON.parse(String(event.data)) as typeof data
      } catch {
        return
      }
      if (data.MessageType === 'ForceKeepAlive' && typeof data.Data === 'number' && data.Data > 0) {
        clearKeepAlive()
        send(s, { MessageType: 'KeepAlive' })
        keepAliveTimer = setInterval(() => send(s, { MessageType: 'KeepAlive' }), (data.Data * 1000) / 2)
        return
      }
      if (data.MessageType === 'KeepAlive') return
      opts.onMessage(data)
    })
    s.addEventListener('close', () => {
      clearKeepAlive()
      if (socket === s) socket = null
      resolveClosed()
      opts.onStatus(false)
      if (stopped) return
      attempts += 1
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null
        start()
      }, reconnectDelay(attempts))
    })
  }

  start()

  return {
    get opened() {
      return opened
    },
    setStarted: (types) => {
      const next = startable(types)
      const s = socket
      if (s && !stopped && s.readyState === WebSocket.OPEN) {
        for (const t of started) if (!next.includes(t)) send(s, { MessageType: `${t}Stop` })
        for (const t of next) if (!started.includes(t)) send(s, { MessageType: `${t}Start`, Data: START_INTERVAL })
      }
      started = next
    },
    stop: () => {
      if (stopped) return closed
      stopped = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      reconnectTimer = null
      clearKeepAlive()
      const s = socket
      if (!s) return closed
      if (s.readyState === WebSocket.OPEN) for (const t of started) send(s, { MessageType: `${t}Stop` })
      if (s.readyState === WebSocket.OPEN) s.close(CLOSE_NORMAL)
      // the server answers the close frame; if it never does, stop waiting so nothing hangs on it
      return Promise.race([closed, new Promise<void>((r) => setTimeout(r, CLOSE_WAIT_MS))])
    },
  }
}
