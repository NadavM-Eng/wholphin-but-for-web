// The live status channel (Server-Sent Events): a waiting device hears when its own request changes, the admin panel hears that something changed. Streams carry no data; the pages refetch with their usual calls.
import type { Context } from 'hono'
import { streamSSE, type SSEStreamingApi } from 'hono/streaming'
import type { AdminCheckResult } from '../adminCheck.ts'

/** Design: docs/spec/auth/live-status-channel-plan.md; security review 6 (L1 to L3). */
export interface SignupEventsOptions {
  /** The store's write counter: it moves only when the data changed. It is the admin streams' `rev`. */
  version: () => number
  /**
   * The public status of a ticket as `/status` answers it (sweeps included), as a string to compare, or null when the
   * ticket no longer works. Called on every wake and timer tick: a stream never keeps a record from connect time (L1).
   */
  statusOf: (ticket: string) => Promise<{ fingerprint: string; final: boolean } | null>
  /** The cached admin check (`/Users/Me`), run again on every ping. */
  checkAdmin: (authorization: string | undefined) => Promise<AdminCheckResult>
  now: () => number
  timings?: Partial<{ pingMs: number; tickMs: number; lifetimeMs: number }>
  pools?: Partial<{ ticket: number; admin: number; perAddress: number; perTicket: number; perToken: number }>
}

type Listener = {
  kind: 'ticket' | 'admin'
  /** The ticket, or the admin's user id. Kept in memory only, never logged. */
  key: string
  address: string
  opened: number
  /** The last thing this stream told: a status fingerprint, or an admin `rev`. */
  last: string
  /** Re-checks and tells what changed (the stream's own job). */
  check: () => Promise<void>
  stop: () => void
}

export interface SignupEvents {
  /** After any engine call: wakes the streams when the data changed. */
  poke(): void
  ticketStream(c: Context, ticket: string, address: string): Promise<Response>
  adminStream(c: Context, authorization: string | undefined, userId: string, address: string): Promise<Response>
  /** Open streams, by kind (tests, diagnostics). */
  open(): { ticket: number; admin: number }
  /** Closes every stream (shutdown, tests). */
  closeAll(): void
}

export function createSignupEvents(opts: SignupEventsOptions): SignupEvents {
  const pingMs = opts.timings?.pingMs ?? 25_000
  const tickMs = opts.timings?.tickMs ?? 30_000
  const lifetimeMs = opts.timings?.lifetimeMs ?? 15 * 60_000
  const pools = { ticket: 150, admin: 20, perAddress: 4, perTicket: 2, perToken: 4, ...opts.pools }
  const listeners = new Set<Listener>()
  let seenVersion = opts.version()
  let ticker: ReturnType<typeof setInterval> | null = null

  const ofKind = (kind: Listener['kind']) => [...listeners].filter((l) => l.kind === kind)
  /** Over a per-key cap, the newest closes the oldest (L2). */
  const makeRoom = (group: Listener[], cap: number) => {
    const sorted = group.sort((a, b) => a.opened - b.opened)
    while (sorted.length >= cap) sorted.shift()?.stop()
  }
  const runChecks = (kinds: Array<Listener['kind']>) => {
    for (const l of listeners) if (kinds.includes(l.kind)) void l.check()
  }
  const syncTicker = () => {
    const need = ofKind('ticket').length > 0
    if (need && !ticker) ticker = setInterval(() => runChecks(['ticket']), tickMs)
    if (!need && ticker) {
      clearInterval(ticker)
      ticker = null
    }
  }

  /** The SSE body shared by both kinds: ping, lifetime, cleanup. */
  function serve(c: Context, l: Omit<Listener, 'check' | 'stop'>, first: (s: SSEStreamingApi) => Promise<void>, check: (s: SSEStreamingApi) => Promise<boolean>, ping?: () => Promise<boolean>) {
    return streamSSE(c, async (stream) => {
      let done = false
      let wake: (() => void) | null = null
      let busy: Promise<void> | null = null
      const listener: Listener = {
        ...l,
        check: async () => {
          // one check at a time per stream: a wake during a check runs one more check after it
          while (busy) await busy
          if (done) return
          busy = (async () => {
            try {
              if (!(await check(stream))) listener.stop()
            } catch {
              listener.stop()
            }
          })()
          await busy
          busy = null
        },
        stop: () => {
          done = true
          listeners.delete(listener)
          syncTicker()
          wake?.()
        },
      }
      stream.onAbort(() => listener.stop())
      listeners.add(listener)
      syncTicker()
      await first(stream)
      while (!done && !stream.aborted) {
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, pingMs)
          wake = () => {
            clearTimeout(t)
            resolve()
          }
        })
        wake = null
        if (done || stream.aborted) break
        if (opts.now() - l.opened >= lifetimeMs) break
        if (ping && !(await ping())) break
        await stream.write(': ping\n\n')
      }
      listener.stop()
    })
  }

  return {
    poke() {
      const v = opts.version()
      if (v === seenVersion) return
      seenVersion = v
      runChecks(['ticket', 'admin'])
    },

    async ticketStream(c, ticket, address) {
      const status = await opts.statusOf(ticket)
      if (!status) return c.json({ code: 'not_found', message: 'Unknown ticket' }, 404)
      // this ticket's and this address's own oldest streams make room first, so a reconnect never meets a full pool
      makeRoom(ofKind('ticket').filter((x) => x.key === ticket), pools.perTicket)
      makeRoom(ofKind('ticket').filter((x) => x.address === address), pools.perAddress)
      if (ofKind('ticket').length >= pools.ticket) return c.json({ code: 'unavailable', message: 'Too many open streams: ask again later' }, 503)
      let last = status.fingerprint
      return serve(
        c,
        { kind: 'ticket', key: ticket, address, opened: opts.now(), last },
        // one at once, so a (re)connect always resyncs
        async (s) => s.writeSSE({ event: 'changed', data: '{}' }),
        async (s) => {
          // L1: looked up again by its ticket every time; a ticket that stopped working closes in silence
          const now = await opts.statusOf(ticket)
          if (!now) return false
          if (now.fingerprint !== last) {
            last = now.fingerprint
            await s.writeSSE({ event: 'changed', data: '{}' })
          }
          return !now.final
        },
      )
    },

    async adminStream(c, authorization, userId, address) {
      makeRoom(ofKind('admin').filter((x) => x.key === userId), pools.perToken)
      makeRoom(ofKind('admin').filter((x) => x.address === address), pools.perAddress)
      if (ofKind('admin').length >= pools.admin) return c.json({ code: 'unavailable', message: 'Too many open streams: ask again later' }, 503)
      let last = opts.version()
      return serve(
        c,
        { kind: 'admin', key: userId, address, opened: opts.now(), last: String(last) },
        async (s) => s.writeSSE({ event: 'changed', data: JSON.stringify({ rev: last }) }),
        async (s) => {
          const v = opts.version()
          if (v !== last) {
            last = v
            await s.writeSSE({ event: 'changed', data: JSON.stringify({ rev: v }) })
          }
          return true
        },
        // a demoted or signed-out administrator loses the stream at the next ping (the check is cached for 60 s)
        async () => (await opts.checkAdmin(authorization)).ok,
      )
    },

    open: () => ({ ticket: ofKind('ticket').length, admin: ofKind('admin').length }),

    closeAll() {
      for (const l of [...listeners]) l.stop()
    },
  }
}
