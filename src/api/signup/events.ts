// Following the sign-up live channel (Server-Sent Events read with fetch): closed while the tab is hidden, reopened when it shows, with backoff after failures; the 60 s polling stays as the fallback.

export type FollowOptions = {
  /** Opens the stream (fetch with the ticket in the body, or the admin's header). */
  open: (signal: AbortSignal) => Promise<Response>
  onEvent: (event: string, data: string) => void
  /** Up once the stream has spoken; down while it is closed, failing or the tab is hidden. */
  onStatus?: (up: boolean) => void
  /** Ends following for good. */
  signal: AbortSignal
  /** An answer that retrying will not change (a ticket the server no longer knows): stop. */
  stopOn?: (status: number) => boolean
  /** Test hooks. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>
  visible?: () => boolean
  onVisibilityChange?: (cb: () => void) => () => void
}

const MIN_BACKOFF_MS = 1000
const MAX_BACKOFF_MS = 60_000

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve()
    const t = setTimeout(done, ms)
    function done() {
      clearTimeout(t)
      signal.removeEventListener('abort', done)
      resolve()
    }
    signal.addEventListener('abort', done)
  })
}

const pageVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
const onPageVisibility = (cb: () => void) => {
  if (typeof document === 'undefined') return () => {}
  document.addEventListener('visibilitychange', cb)
  return () => document.removeEventListener('visibilitychange', cb)
}

/** Reads `event:` / `data:` blocks from a text/event-stream body until it ends or `signal` aborts. Comments are skipped. */
export async function readEventStream(body: ReadableStream<Uint8Array>, onEvent: (event: string, data: string) => void, signal: AbortSignal): Promise<void> {
  const reader = body.getReader()
  const stop = () => void reader.cancel().catch(() => {})
  signal.addEventListener('abort', stop)
  // an abort that came before reading started fires no event any more
  if (signal.aborted) stop()
  const dec = new TextDecoder()
  let buf = ''
  let event = 'message'
  let data: string[] = []
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return
      buf += dec.decode(value, { stream: true })
      let nl: number
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).replace(/\r$/, '')
        buf = buf.slice(nl + 1)
        if (line === '') {
          if (data.length || event !== 'message') onEvent(event, data.join('\n'))
          event = 'message'
          data = []
        } else if (line.startsWith(':')) {
          // a comment: the server's keep-alive ping
        } else {
          const colon = line.indexOf(':')
          const field = colon < 0 ? line : line.slice(0, colon)
          const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '')
          if (field === 'event') event = value
          else if (field === 'data') data.push(value)
        }
      }
    }
  } finally {
    signal.removeEventListener('abort', stop)
  }
}

/** Follows a stream until `signal` aborts: reconnects after the server's lifetime close, backs off 1 s to 60 s after failures. */
export async function followEvents(o: FollowOptions): Promise<void> {
  const sleep = o.sleep ?? abortableSleep
  const visible = o.visible ?? pageVisible
  const onVisibility = o.onVisibilityChange ?? onPageVisibility
  let backoff = MIN_BACKOFF_MS
  let up = false
  const status = (next: boolean) => {
    if (next !== up) {
      up = next
      o.onStatus?.(next)
    }
  }
  while (!o.signal.aborted) {
    if (!visible()) {
      status(false)
      // wait for the tab to show again (or the end)
      await new Promise<void>((resolve) => {
        const off = onVisibility(() => {
          if (visible()) done()
        })
        const done = () => {
          off()
          o.signal.removeEventListener('abort', done)
          resolve()
        }
        o.signal.addEventListener('abort', done)
      })
      continue
    }
    const attempt = new AbortController()
    const endAttempt = () => attempt.abort()
    o.signal.addEventListener('abort', endAttempt)
    const offVisibility = onVisibility(() => {
      if (!visible()) attempt.abort()
    })
    let spoke = false
    try {
      const res = await o.open(attempt.signal)
      if (!res.ok || !res.body) {
        if (o.stopOn?.(res.status)) return
        throw new Error(`HTTP ${res.status}`)
      }
      await readEventStream(
        res.body,
        (event, data) => {
          if (!spoke) {
            spoke = true
            backoff = MIN_BACKOFF_MS
            status(true)
          }
          o.onEvent(event, data)
        },
        attempt.signal,
      )
      status(false)
      // closed by the server after it spoke (its lifetime limit): reconnect at once
      if (spoke) continue
    } catch {
      status(false)
      if (o.signal.aborted) break
      // hidden meanwhile: the loop waits for the tab, no backoff needed
      if (!visible()) continue
    } finally {
      o.signal.removeEventListener('abort', endAttempt)
      offVisibility()
    }
    if (o.signal.aborted) break
    await sleep(backoff, o.signal)
    backoff = Math.min(backoff * 2, MAX_BACKOFF_MS)
  }
  status(false)
}
