// Following the sign-up live channel: events read from a fetch stream, the up/down signal, backoff after failures, a dead ticket stops it, a hidden tab closes it.
import { describe, expect, it, vi } from 'vitest'
import { followEvents, readEventStream } from './events'

const enc = new TextEncoder()
/** A text/event-stream body that sends `chunks`, then ends (or stays open when `hold`). */
function body(chunks: string[], hold = false): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch))
      if (!hold) c.close()
    },
  })
}
const ok = (chunks: string[], hold = false) => new Response(body(chunks, hold), { status: 200, headers: { 'content-type': 'text/event-stream' } })

describe('readEventStream', () => {
  it('reads named events with their data, across chunk borders, and skips the keep-alive comments', async () => {
    const seen: string[] = []
    await readEventStream(body(['event: changed\ndata: {"rev"', ': 3}\n\n: ping\n\nevent: chan', 'ged\ndata: {}\n\n']), (e, d) => seen.push(`${e} ${d}`), new AbortController().signal)
    expect(seen).toEqual(['changed {"rev": 3}', 'changed {}'])
  })
})

describe('followEvents', () => {
  it('reports up once the stream speaks, hands on its events, and reconnects at once after the server closes it', async () => {
    const stop = new AbortController()
    const seen: string[] = []
    const status: boolean[] = []
    let opens = 0
    await followEvents({
      open: async () => {
        opens++
        if (opens === 3) stop.abort()
        return ok(['event: changed\ndata: {}\n\n'])
      },
      onEvent: (e) => seen.push(e),
      onStatus: (u) => status.push(u),
      signal: stop.signal,
      sleep: async () => {
        throw new Error('no backoff after a stream that spoke')
      },
      visible: () => true,
      onVisibilityChange: () => () => {},
    })
    expect(opens).toBe(3)
    expect(seen.length).toBeGreaterThanOrEqual(2)
    expect(status[0]).toBe(true)
    expect(status.at(-1)).toBe(false)
  })

  it('backs off 1 s, 2 s, 4 s … up to 60 s while the server fails', async () => {
    const stop = new AbortController()
    const waits: number[] = []
    await followEvents({
      open: async () => new Response(null, { status: 503 }),
      onEvent: () => {},
      signal: stop.signal,
      sleep: async (ms) => {
        waits.push(ms)
        if (waits.length === 8) stop.abort()
      },
      visible: () => true,
      onVisibilityChange: () => () => {},
    })
    expect(waits).toEqual([1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000])
  })

  it('stops for good on an answer retrying cannot change (a ticket the server no longer knows)', async () => {
    const open = vi.fn(async () => new Response(null, { status: 404 }))
    await followEvents({ open, onEvent: () => {}, signal: new AbortController().signal, stopOn: (s) => s === 404, visible: () => true, onVisibilityChange: () => () => {} })
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('does not open while the tab is hidden, and opens when it shows again', async () => {
    const stop = new AbortController()
    let shown = false
    let notify: () => void = () => {}
    const open = vi.fn(async () => {
      stop.abort()
      return ok([], true)
    })
    const following = followEvents({
      open,
      onEvent: () => {},
      signal: stop.signal,
      visible: () => shown,
      onVisibilityChange: (cb) => {
        notify = cb
        return () => {}
      },
    })
    await new Promise((r) => setTimeout(r, 20))
    expect(open).not.toHaveBeenCalled()
    shown = true
    notify()
    await following
    expect(open).toHaveBeenCalledTimes(1)
  })
})
