// /wh-api/seerr-access/admin: the administrator's side of Request content without a Seerr sign-in; the Seerr key (write-only), the connection check, the list of people asking, approve and decline, the sign-up "Requests" tick, and a live stream.
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { AccessState, SeerrConnectionState } from '../../src/api/seerrAccess/types.ts'
import type { AdminCheck } from '../adminCheck.ts'
import type { JsonStore } from '../dataStore.ts'
import { clientAddress } from '../requestInfo.ts'
import { sameOriginJson } from '../sameOriginJson.ts'
import type { SignupEvents } from '../signup/events.ts'
import { createRateLimiter, limitKey } from '../signup/rateLimit.ts'
import { cleanNote, newAskId, sweep, toRow, type AccessData } from './accessStore.ts'
import type { SeerrConnectionCheck } from './connection.ts'
import { GrantError, type Grant } from './grantAccess.ts'
import { isPlausibleSeerrKey, type KeyStore } from './keyStore.ts'

/**
 * Design: docs/spec/auth/seerr-no-sign-in-plan.md 1 and 4; security review 9 (M2: the admin check that needs
 * IsAdministrator === true, never the user check's isAdmin). The key is never in an answer, a log line or an error.
 */
export const SEERR_ACCESS_ADMIN_MOUNT = '/wh-api/seerr-access/admin'

export interface AccessAdminOptions {
  cfg: { trustProxy: boolean }
  checkAdmin: AdminCheck
  store: JsonStore<AccessData>
  keys: KeyStore
  connection: SeerrConnectionCheck
  grant: Grant
  events: SignupEvents
  now?: () => number
}

const STATES: readonly string[] = ['waiting', 'approved', 'declined']

/** Connection states that stop an approval, as the error codes of the same name. */
function blocking(state: SeerrConnectionState): 'not_configured' | 'unreachable' | 'bad_key' | 'csrf_on' | 'jellyfin_login_off' | 'unsafe' | null {
  return state === 'ok' ? null : state
}

export function createAccessAdminRoutes(opts: AccessAdminOptions) {
  const now = opts.now ?? Date.now
  const keyLimit = createRateLimiter([{ limit: 10, windowMs: 60_000 }], now)
  const writeLimit = createRateLimiter([{ limit: 60, windowMs: 60_000 }], now)
  const app = new Hono<{ Variables: { adminId: string } }>()

  const answer = (c: Context, status: number, body: unknown) => {
    c.header('cache-control', 'no-store')
    return c.json(body, status as 200)
  }
  const refuse = (c: Context, status: number, code: string, message: string, retryAfterS?: number) => {
    if (retryAfterS) c.header('retry-after', String(retryAfterS))
    return answer(c, status, { code, message })
  }
  const statusOf = (code: string) => (code === 'unreachable' ? 502 : code === 'user_gone' ? 410 : code === 'unauthorized' ? 401 : code === 'forbidden' ? 403 : code === 'invalid' ? 400 : code === 'unknown' ? 502 : 409)

  app.use('*', sameOriginJson(opts.cfg))
  app.use('*', bodyLimit({ maxSize: 4096, onError: (c) => refuse(c, 413, 'invalid', 'Too large') }))
  app.use('*', async (c, next) => {
    const r = await opts.checkAdmin(c.req.header('authorization'))
    if (!r.ok) {
      if (r.reason === 'unavailable') return refuse(c, 503, 'unknown', 'Jellyfin did not answer')
      return refuse(c, r.reason === 'unauthorized' ? 401 : 403, r.reason, 'Administrators only')
    }
    c.set('adminId', r.userId)
    await next()
  })

  async function body(c: Context): Promise<Record<string, unknown> | null> {
    try {
      const text = await c.req.text()
      const v: unknown = text ? JSON.parse(text) : {}
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
    } catch {
      return null
    }
  }

  // ---- the connection ----

  app.get('/connection', async (c) => answer(c, 200, await opts.connection.current(c.req.query('check') === '1')))

  app.post('/connection/test', async (c) => {
    const lim = keyLimit.hit(c.get('adminId'))
    if (!lim.ok) return refuse(c, 429, 'rate_limited', 'Too many tries', lim.retryAfterS)
    const b = await body(c)
    if (!b || !isPlausibleSeerrKey(b.apiKey)) return answer(c, 200, { ok: false, state: 'bad_key', seerrVersion: null })
    return answer(c, 200, await opts.connection.test(b.apiKey))
  })

  app.put('/connection', async (c) => {
    const lim = keyLimit.hit(c.get('adminId'))
    if (!lim.ok) return refuse(c, 429, 'rate_limited', 'Too many tries', lim.retryAfterS)
    if (opts.keys.source() === 'env') return refuse(c, 409, 'env_key', "The key is set in the server's configuration")
    if (!opts.keys.canStore()) return refuse(c, 409, 'not_configured', 'This server cannot keep a key')
    const b = await body(c)
    if (!b || !isPlausibleSeerrKey(b.apiKey)) return refuse(c, 400, 'bad_key', 'Seerr refused this key')
    const t = await opts.connection.test(b.apiKey)
    if (t.state === 'unreachable') return refuse(c, 502, 'unreachable', 'Seerr did not answer')
    if (!t.ok) return refuse(c, 400, 'bad_key', 'Seerr refused this key')
    await opts.keys.save(b.apiKey, c.get('adminId'))
    opts.connection.invalidate()
    return answer(c, 200, await opts.connection.current(true))
  })

  app.delete('/connection', async (c) => {
    if (opts.keys.source() === 'env') return refuse(c, 409, 'env_key', "The key is set in the server's configuration")
    if (opts.keys.canStore()) await opts.keys.remove()
    opts.connection.invalidate()
    return answer(c, 200, await opts.connection.current(true))
  })

  // ---- people asking ----

  app.get('/count', (c) => answer(c, 200, { waiting: opts.store.read().asks.filter((a) => a.state === 'waiting').length }))

  app.get('/asks', async (c) => {
    const wanted = (c.req.query('state') ?? '').split(',').filter(Boolean)
    if (wanted.some((s) => !STATES.includes(s))) return refuse(c, 400, 'invalid', 'Unknown state')
    if (opts.store.read().asks.some((a) => a.state !== 'waiting')) await opts.store.mutate((d) => void sweep(d, now()))
    const rows = opts.store
      .read()
      .asks.filter((a) => !wanted.length || wanted.includes(a.state as AccessState))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(toRow)
    return answer(c, 200, rows)
  })

  app.post('/asks/:id/approve', async (c) => {
    const lim = writeLimit.hit(c.get('adminId'))
    if (!lim.ok) return refuse(c, 429, 'rate_limited', 'Too many requests', lim.retryAfterS)
    const id = c.req.param('id')
    const ask = opts.store.read().asks.find((a) => a.id === id)
    if (!ask) return refuse(c, 404, 'not_found', 'No such ask')
    if (ask.state === 'approved') return answer(c, 200, toRow(ask))
    const conn = await opts.connection.current()
    const stop = blocking(conn.state)
    if (stop) return refuse(c, statusOf(stop), stop, 'Seerr cannot be changed from here right now')
    try {
      const { grant: granted } = await opts.grant(ask.jellyfinUserId, c.req.header('authorization'))
      const row = await opts.store.mutate((d) => {
        const a = d.asks.find((x) => x.id === id)
        if (!a) return null
        a.state = 'approved'
        a.decidedAt = new Date(now()).toISOString()
        a.decidedBy = c.get('adminId')
        a.declineReason = null
        a.granted = granted
        return toRow(a)
      })
      opts.events.poke()
      return row ? answer(c, 200, row) : refuse(c, 404, 'not_found', 'No such ask')
    } catch (e) {
      if (e instanceof GrantError) return refuse(c, statusOf(e.code), e.code, e.message)
      throw e
    }
  })

  app.post('/asks/:id/decline', async (c) => {
    const lim = writeLimit.hit(c.get('adminId'))
    if (!lim.ok) return refuse(c, 429, 'rate_limited', 'Too many requests', lim.retryAfterS)
    const b = await body(c)
    if (!b) return refuse(c, 400, 'invalid', 'Send JSON')
    const reason = cleanNote(b.reason)
    if (reason === false) return refuse(c, 400, 'invalid', 'The reason is too long')
    const id = c.req.param('id')
    const row = await opts.store.mutate((d) => {
      const a = d.asks.find((x) => x.id === id)
      if (!a) return null
      a.state = 'declined'
      a.decidedAt = new Date(now()).toISOString()
      a.decidedBy = c.get('adminId')
      a.declineReason = reason
      a.granted = null
      return toRow(a)
    })
    if (!row) return refuse(c, 404, 'not_found', 'No such ask')
    opts.events.poke()
    return answer(c, 200, row)
  })

  app.delete('/asks/:id', async (c) => {
    const id = c.req.param('id')
    const out = await opts.store.mutate((d) => {
      const a = d.asks.find((x) => x.id === id)
      if (!a) return 'not_found' as const
      if (a.state === 'waiting') return 'waiting' as const
      d.asks = d.asks.filter((x) => x !== a)
      return 'ok' as const
    })
    if (out === 'not_found') return refuse(c, 404, 'not_found', 'No such ask')
    if (out === 'waiting') return refuse(c, 400, 'invalid', 'Decide it first')
    opts.events.poke()
    return c.body(null, 204)
  })

  // the sign-up approval's "Requests" tick (owner): the same writes as an approval, for an account just made
  app.post('/grant', async (c) => {
    const lim = writeLimit.hit(c.get('adminId'))
    if (!lim.ok) return refuse(c, 429, 'rate_limited', 'Too many requests', lim.retryAfterS)
    const b = await body(c)
    const raw = typeof b?.jellyfinUserId === 'string' ? b.jellyfinUserId.replace(/-/g, '').toLowerCase() : ''
    if (!/^[0-9a-f]{32}$/.test(raw)) return refuse(c, 400, 'invalid', 'Not a Jellyfin user id')
    const conn = await opts.connection.current()
    const stop = blocking(conn.state)
    if (stop) return refuse(c, statusOf(stop), stop, 'Seerr cannot be changed from here right now')
    try {
      const { grant, name } = await opts.grant(raw, c.req.header('authorization'))
      // every grant is on the list as an approved row, with who gave it and when (security review 9 addendum)
      const at = new Date(now()).toISOString()
      await opts.store.mutate((d) => {
        sweep(d, now())
        d.asks.push({ id: newAskId(), jellyfinUserId: raw, name, reason: 'granted', note: null, state: 'approved', createdAt: at, decidedAt: at, decidedBy: c.get('adminId'), declineReason: null, granted: grant })
      })
      opts.events.poke()
      return answer(c, 200, grant)
    } catch (e) {
      if (e instanceof GrantError) return refuse(c, statusOf(e.code), e.code, e.message)
      throw e
    }
  })

  app.get('/events', async (c) => {
    const address = limitKey(clientAddress(c, opts.cfg))
    return opts.events.adminStream(c, c.req.header('authorization'), c.get('adminId'), address)
  })

  app.all('*', (c) => refuse(c, 404, 'not_found', 'No such route'))
  return app
}
