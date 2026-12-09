// The /wh-api/qc/qr routes (one-tap QR sign-in): a device showing a Quick Connect QR gets a short-lived number, and a signed-in phone that scanned it learns whether one tap is allowed; our server never sees the code.
import { randomBytes } from 'node:crypto'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { QcDevice, QcQrCheck, QcQrIssue } from '../../src/api/qcPopup/types.ts'
import type { ServerConfig } from '../config.ts'
import { clientAddress } from '../requestInfo.ts'
import { sameOriginJson } from '../sameOriginJson.ts'
import { createRateLimiter, limitKey } from '../signup/rateLimit.ts'
import type { HomeTest } from './home.ts'
import { deviceFromUserAgent } from './match.ts'
import type { UserCheck } from './userCheck.ts'

/** Design: docs/spec/auth/qr-one-tap-plan.md (option E of qr-sign-in-research.md), security review 8. */
export const QC_QR_MOUNT = '/wh-api/qc/qr'
const MIN = 60_000

export interface QcQrRouteDeps {
  cfg: Pick<ServerConfig, 'trustProxy'>
  checkUser: UserCheck
  home: HomeTest
  now?: () => number
  /** Tests make them small. */
  limits?: Partial<{ ttlMs: number; issuePerHour: number; checksPerMinute: number; authFails: number; liveMax: number }>
}

type Issued = { device: QcDevice; address: string; expiresAt: number }

export function createQcQrRoutes(deps: QcQrRouteDeps): Hono {
  const now = deps.now ?? Date.now
  const L = deps.limits ?? {}
  // a new number every 30 s, each good for 60 s: a scan just before the refresh still works, a forwarded link soon dies
  const ttlMs = L.ttlMs ?? 60_000
  const liveMax = L.liveMax ?? 2000
  // two devices showing a QR for an hour, at one number every 30 s
  const issueLimit = createRateLimiter([{ limit: L.issuePerHour ?? 240, windowMs: 60 * MIN }], now)
  const checkLimit = createRateLimiter([{ limit: L.checksPerMinute ?? 30, windowMs: MIN }], now)
  const authFails = createRateLimiter([{ limit: L.authFails ?? 20, windowMs: MIN }], now)
  /** nonce -> what it was issued to; memory only, never logged. */
  const issued = new Map<string, Issued>()

  const sweep = (t: number) => {
    for (const [n, x] of issued) if (x.expiresAt <= t) issued.delete(n)
  }

  const app = new Hono()
  app.onError((err, c) => {
    console.error('qc qr: request failed:', err instanceof Error ? err.message : err)
    return c.json({ code: 'internal', message: 'Something went wrong' }, 500)
  })
  app.use(async (c, next) => {
    c.header('cache-control', 'no-store')
    await next()
  })
  app.use(sameOriginJson(deps.cfg))
  app.use(bodyLimit({ maxSize: 512, onError: (c) => c.json({ code: 'too_large', message: 'Request too large' }, 413) }))

  async function body(c: Context): Promise<Record<string, unknown> | null> {
    try {
      const v: unknown = await c.req.json()
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
    } catch {
      return null
    }
  }

  /**
   * The device showing a QR asks for a number. Only callers at home get one (review 8, T2): a number issued elsewhere
   * could never give one tap, and outsiders then hold nothing here and cannot fill the store. It never sends the code.
   */
  app.post('/', async (c) => {
    const none = () => c.json({ nonce: null } satisfies QcQrIssue)
    const address = clientAddress(c, deps.cfg)
    if (!(await deps.home.isHome(address))) return none()
    if (!issueLimit.hit(limitKey(address)).ok) return none()
    const t = now()
    sweep(t)
    if (issued.size >= liveMax) return none()
    const nonce = randomBytes(16).toString('base64url')
    const device = deviceFromUserAgent(c.req.header('user-agent'))
    issued.set(nonce, { device, address, expiresAt: t + ttlMs })
    return c.json({ nonce, expiresAt: t + ttlMs, device } satisfies QcQrIssue)
  })

  /**
   * A signed-in phone that scanned the QR asks whether one tap is allowed. Yes only when the number is known, alive and
   * unused (this check uses it up, whatever the answer), the person is no administrator (Q2), and both the phone and
   * the device it was issued to are at home. A no says why (only to a signed-in caller); since every check uses the
   * number up, a number cannot be tried twice.
   */
  app.post('/check', async (c) => {
    const no = (why: 'admin' | 'stale' | 'away') => c.json({ oneTap: false, why } satisfies QcQrCheck)
    const address = clientAddress(c, deps.cfg)
    const addressKey = limitKey(address)
    const blocked = authFails.blocked(addressKey)
    if (!blocked.ok) {
      c.header('retry-after', String(blocked.retryAfterS))
      return c.json({ code: 'rate_limited', message: 'Too many requests: try again later' }, 429)
    }
    const me = await deps.checkUser(c.req.header('authorization'))
    if (!me.ok) {
      if (me.reason === 'unauthorized') {
        authFails.hit(addressKey)
        return c.json({ code: 'unauthorized', message: 'Sign in first' }, 401)
      }
      return me.reason === 'forbidden' ? c.json({ code: 'forbidden', message: 'Not for this account' }, 403) : c.json({ code: 'unavailable', message: 'The server could not check who you are' }, 503)
    }
    const limited = checkLimit.hit(me.userId)
    if (!limited.ok) {
      c.header('retry-after', String(limited.retryAfterS))
      return c.json({ code: 'rate_limited', message: 'Too many requests: try again later' }, 429)
    }
    const raw = (await body(c))?.nonce
    const nonce = typeof raw === 'string' && /^[\w-]{16,64}$/.test(raw) ? raw : null
    const t = now()
    sweep(t)
    const entry = nonce ? issued.get(nonce) : undefined
    if (nonce) issued.delete(nonce)
    // the number is used up above, whatever follows; the reasons go only to signed-in callers, in this order
    if (me.isAdmin) return no('admin')
    if (!entry || entry.expiresAt <= t) return no('stale')
    if (!(await deps.home.isHome(address)) || !(await deps.home.isHome(entry.address))) return no('away')
    return c.json({ oneTap: true, device: entry.device } satisfies QcQrCheck)
  })

  return app
}
