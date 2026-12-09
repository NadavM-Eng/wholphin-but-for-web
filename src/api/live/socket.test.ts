// Tests for the shared socket's Start/Stop types switched while it is open (the rest of its behaviour: src/features/admin/api/liveSocket.test.ts).
import { describe, expect, it } from 'vitest'
import { openLiveSocket } from './socket'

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

function setup(types: string[] = []) {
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


describe('setStarted', () => {
  it('sends Start for new types and Stop for dropped ones on an open socket, and starts the current ones on open', () => {
    const { live, sockets } = setup([])
    live.setStarted(['Sessions', 'UserDataChanged'])
    expect(sockets[0].sent).toEqual([])
    sockets[0].serverOpen()
    expect(sockets[0].sent).toEqual([{ MessageType: 'SessionsStart', Data: '0,1000' }])
    live.setStarted(['ActivityLogEntry', 'ActivityLogEntry'])
    expect(sockets[0].sent.slice(1)).toEqual([{ MessageType: 'SessionsStop' }, { MessageType: 'ActivityLogEntryStart', Data: '0,1000' }])
    live.setStarted([])
    expect(sockets[0].sent.at(-1)).toEqual({ MessageType: 'ActivityLogEntryStop' })
    void live.stop()
    expect(sockets[0].sent.at(-1)).toEqual({ MessageType: 'ActivityLogEntryStop' })
  })
})
