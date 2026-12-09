// Tests for the app's one Jellyfin WebSocket (src/api/live/socket.ts, first written for the admin panel): Start/Stop and keep-alive messages, one reconnect at a time, and a stop that completes the close handshake.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLOSE_WAIT_MS, openLiveSocket, reconnectDelay, RECONNECT_MAX_MS } from '../../../api/live/socket'

class FakeSocket {
  readyState = 0
  sent: { MessageType: string; Data?: unknown }[] = []
  closeCodes: (number | undefined)[] = []
  private listeners = new Map<string, ((e: unknown) => void)[]>()
  readonly url: string
  constructor(url: string) {
    this.url = url
  }
  addEventListener(type: string, l: (e: unknown) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), l])
  }
  private fire(type: string, e: unknown = {}) {
    for (const l of this.listeners.get(type) ?? []) l(e)
  }
  send(data: string) {
    this.sent.push(JSON.parse(data) as { MessageType: string })
  }
  close(code?: number) {
    this.closeCodes.push(code)
    this.readyState = 2
  }
  serverOpen() {
    this.readyState = 1
    this.fire('open')
  }
  serverMessage(m: object) {
    this.fire('message', { data: JSON.stringify(m) })
  }
  /** The close finishes (the server answered the close frame, or the connection dropped). */
  closed() {
    this.readyState = 3
    this.fire('close')
  }
}

function setup(types = ['Sessions', 'ScheduledTasksInfo', 'ActivityLogEntry', 'RestartRequired']) {
  const sockets: FakeSocket[] = []
  const messages: unknown[] = []
  const status: boolean[] = []
  const live = openLiveSocket({
    url: 'ws://server.invalid/socket?ApiKey=t',
    types,
    onMessage: (m) => void messages.push(m),
    onStatus: (up) => void status.push(up),
    createSocket: (url) => {
      const s = new FakeSocket(url)
      sockets.push(s)
      return s as unknown as WebSocket
    },
  })
  const open = () => sockets.filter((s) => s.readyState !== 3)
  return { live, sockets, messages, status, open }
}

describe('openLiveSocket', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('starts the subscriptions that need it once open, passes messages on, and answers the keep-alive', () => {
    const { sockets, messages, status } = setup()
    expect(sockets).toHaveLength(1)
    sockets[0]!.serverOpen()
    expect(status).toEqual([true])
    expect(sockets[0]!.sent).toEqual([
      { MessageType: 'SessionsStart', Data: '0,1000' },
      { MessageType: 'ScheduledTasksInfoStart', Data: '0,1000' },
      { MessageType: 'ActivityLogEntryStart', Data: '0,1000' },
    ])
    sockets[0]!.serverMessage({ MessageType: 'ForceKeepAlive', Data: 60 })
    expect(sockets[0]!.sent.at(-1)).toEqual({ MessageType: 'KeepAlive' })
    vi.advanceTimersByTime(30_000)
    expect(sockets[0]!.sent.filter((m) => m.MessageType === 'KeepAlive')).toHaveLength(2)
    sockets[0]!.serverMessage({ MessageType: 'RestartRequired' })
    expect(messages).toEqual([{ MessageType: 'RestartRequired' }])
  })

  it('reconnects after the server drops it, with backoff, and never has two sockets at once', () => {
    const { sockets, status, open } = setup()
    sockets[0]!.serverOpen()
    sockets[0]!.closed()
    expect(status).toEqual([true, false])
    vi.advanceTimersByTime(999)
    expect(sockets).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(sockets).toHaveLength(2)
    expect(open()).toHaveLength(1)
    // fails again without opening: the wait grows
    sockets[1]!.closed()
    vi.advanceTimersByTime(1499)
    expect(sockets).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(sockets).toHaveLength(3)
    expect(open()).toHaveLength(1)
  })

  it('grows the wait by 1.5 up to five minutes', () => {
    expect(reconnectDelay(1)).toBe(1000)
    expect(reconnectDelay(2)).toBe(1500)
    expect(reconnectDelay(3)).toBe(2250)
    expect(reconnectDelay(40)).toBe(RECONNECT_MAX_MS)
  })

  it('stop sends the Stop messages, closes with code 1000 and resolves only once the close is done; nothing reconnects', async () => {
    const { live, sockets } = setup()
    sockets[0]!.serverOpen()
    sockets[0]!.sent = []
    let done = false
    const stopping = live.stop().then(() => (done = true))
    expect(sockets[0]!.sent.map((m) => m.MessageType)).toEqual(['SessionsStop', 'ScheduledTasksInfoStop', 'ActivityLogEntryStop'])
    expect(sockets[0]!.closeCodes).toEqual([1000])
    await Promise.resolve()
    expect(done).toBe(false)
    sockets[0]!.closed()
    await stopping
    expect(done).toBe(true)
    vi.advanceTimersByTime(600_000)
    expect(sockets).toHaveLength(1)
  })

  it('stopped while connecting, it waits for the connection and then closes it cleanly instead of cutting it', () => {
    const { live, sockets, status } = setup()
    void live.stop()
    expect(sockets[0]!.closeCodes).toEqual([])
    sockets[0]!.serverOpen()
    expect(sockets[0]!.closeCodes).toEqual([1000])
    expect(sockets[0]!.sent).toEqual([])
    expect(status).toEqual([])
  })

  it('stopped while waiting to reconnect, it opens nothing more', async () => {
    const { live, sockets } = setup()
    sockets[0]!.closed()
    await live.stop()
    vi.advanceTimersByTime(600_000)
    expect(sockets).toHaveLength(1)
  })

  it('does not wait for ever when the server never answers the close', async () => {
    const { live, sockets } = setup()
    sockets[0]!.serverOpen()
    let done = false
    void live.stop().then(() => (done = true))
    await vi.advanceTimersByTimeAsync(CLOSE_WAIT_MS)
    expect(done).toBe(true)
  })
})
