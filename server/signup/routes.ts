// The /wh-api/signup routes: public form, reset and ticket routes and the administrator routes, over the shared engine and the data-folder store, with the bot check, limits and errors as { code, message }.
import { randomBytes } from 'node:crypto'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { createSignupEngine, defaultSignupSettings, validSettings, type EngineDeps, type SignupData, type SignupEngine, type SignupRecord } from '../../src/api/signup/engine.ts'
import { SignupError } from '../../src/api/signup/errors.ts'
import { SIGNUP_ERROR_STATUS, SIGNUP_STATES, type RequestKind, type SignupErrorCode, type SignupState } from '../../src/api/signup/types.ts'
import type { AdminCheck } from '../adminCheck.ts'
import type { ServerConfig, SignupConfig } from '../config.ts'
import type { JsonStore } from '../dataStore.ts'
import { clientAddress } from '../requestInfo.ts'
import { sameOriginJson } from '../sameOriginJson.ts'
import type { BotCheck } from './botCheck.ts'
import type { Mailer } from './mail.ts'
import { createSignupEvents, type SignupEventsOptions } from './events.ts'
import { createRateLimiter, limitKey, type RateLimiter } from './rateLimit.ts'
import type { SignupSecrets } from './secrets.ts'

export const SIGNUP_MOUNT = '/wh-api/signup'
const BODY_MAX = 4096
const MIN = 60_000
const HOUR = 60 * MIN

export interface SignupRouteDeps {
  cfg: Pick<ServerConfig, 'trustProxy'> & { signup: SignupConfig }
  store: JsonStore<SignupData>
  secrets: SignupSecrets
  botCheck: BotCheck
  checkAdmin: AdminCheck
  mailer: Mailer
  now?: () => number
  log?: (line: string) => void
  /** Limits (plan 7.2); tests make them small. */
  limits?: Partial<Record<'form' | 'formDay' | 'formAll' | 'challenge' | 'ticket' | 'admin', number>>
  /** The live status channel's clocks and pools; tests make them small. */
  events?: Pick<SignupEventsOptions, 'timings' | 'pools'>
}

/** Turns what a data file holds into valid sign-up data: settings fall back to the defaults, broken entries are dropped. */
export function reviveSignupData(raw: unknown): SignupData {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<SignupData>
  const settings = validSettings(o.settings) ? o.settings : { ...defaultSignupSettings(), ...(o.settings ?? {}) }
  const requests = Array.isArray(o.requests)
    ? o.requests.filter((r): r is SignupRecord => !!r && typeof r === 'object' && typeof r.id === 'string' && SIGNUP_STATES.includes(r.state)).map((r) => ({ ...r, kind: r.kind === 'reset' ? 'reset' : 'signup' }) as SignupRecord)
    : []
  return { settings: validSettings(settings) ? settings : defaultSignupSettings(), requests }
}

type Env = { Variables: { admin: string } }

function errorBody(code: SignupErrorCode, message: string) {
  return { code, message }
}

export function createSignupRoutes(deps: SignupRouteDeps): Hono<Env> {
  const now = deps.now ?? Date.now
  const log = deps.log ?? ((line: string) => console.log(line))
  const L = deps.limits ?? {}
  const limiter = (rules: Array<[number, number]>): RateLimiter => createRateLimiter(rules.map(([limit, windowMs]) => ({ limit, windowMs })), now)
  // Per address: more than any household asks (owner: people may ask as often as they like; a whole home shares one
  // address). The bot check, the ceiling for everyone and the waiting-list caps are the real guards (security review 3, N5).
  // Security review 5 (R1) suggested 6 an hour and 20 a day; the lead kept 20 and 60 as an accepted choice: the owner tests
  // a lot, often making several accounts in a row, and real people must never be blocked.
  const formLimit = limiter([[L.form ?? 20, HOUR], [L.formDay ?? 60, 24 * HOUR]])
  const formAllLimit = limiter([[L.formAll ?? 30, HOUR]])
  const challengeLimit = limiter([[L.challenge ?? 30, MIN]])
  const ticketLimit = limiter([[L.ticket ?? 30, MIN]])
  const adminLimit = limiter([[L.admin ?? 120, MIN]])

  const engineDeps: EngineDeps = {
    now,
    randomToken: (bytes) => randomBytes(bytes).toString('base64url'),
    randomId: () => randomBytes(16).toString('hex'),
    ticketKey: deps.secrets.ticketKey,
    seal: deps.secrets.seal,
    unseal: deps.secrets.unseal,
    emailKey: deps.secrets.emailKey,
    mailConfigured: () => deps.mailer.configured(),
    sendMail: (r, what) => deps.mailer.send(r, what),
    publicUrl: () => deps.cfg.signup.publicUrl,
  }
  /** Every engine call goes through the store's queue: the clock rules may change data even on a read. */
  const exec = <R>(fn: (e: SignupEngine) => R) => deps.store.mutate((d) => fn(createSignupEngine(d, engineDeps)))
  /** Every engine call; afterwards the live streams hear of it when the data changed. */
  const run = async <R>(fn: (e: SignupEngine) => R): Promise<R> => {
    try {
      return await exec(fn)
    } finally {
      events.poke()
    }
  }
  const events = createSignupEvents({
    version: () => deps.store.version(),
    statusOf: async (ticket) => {
      try {
        const s = await run((e) => e.status(ticket))
        // pending and approved can still change; anything else is the request's last word
        return { fingerprint: JSON.stringify(s), final: s.state !== 'pending' && s.state !== 'approved' }
      } catch {
        // an unknown ticket (replaced by a repeat, retired by link delivery, erased): the stream closes in silence
        return null
      }
    },
    checkAdmin: (authorization) => deps.checkAdmin(authorization),
    now,
    ...deps.events,
  })

  const app = new Hono<Env>()

  app.onError((err, c) => {
    if (err instanceof SignupError && err.code !== 'network' && err.code !== 'unknown') {
      return c.json(errorBody(err.code, err.message), SIGNUP_ERROR_STATUS[err.code] as 400)
    }
    console.error('signup: request failed:', err instanceof Error ? err.message : err)
    return c.json({ code: 'internal', message: 'Something went wrong' }, 500)
  })

  const refuse = (c: Context, r: { ok: true } | { ok: false; retryAfterS: number }) => {
    if (r.ok) return null
    c.header('retry-after', String(r.retryAfterS))
    return c.json(errorBody('rate_limited', 'Too many requests: try again later'), 429)
  }
  /** Counts the request. */
  const limited = (c: Context, l: RateLimiter, key: string) => refuse(c, l.hit(key))
  /** Only looks: the caller counts it once the request was accepted. */
  const ceiling = (c: Context, l: RateLimiter, key: string) => refuse(c, l.blocked(key))

  app.use(async (c, next) => {
    c.header('cache-control', 'no-store')
    await next()
  })
  // cross-site writes: our own origin only, and JSON only (shared with the pop-up routes)
  app.use(sameOriginJson(deps.cfg))
  app.use(bodyLimit({ maxSize: BODY_MAX, onError: (c) => c.json(errorBody('too_large', 'Request too large'), 413) }))

  async function body(c: Context): Promise<Record<string, unknown>> {
    let v: unknown
    try {
      v = await c.req.json()
    } catch {
      throw new SignupError('invalid', 'Not valid JSON')
    }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new SignupError('invalid', 'Send a JSON object')
    return v as Record<string, unknown>
  }

  // ---- public ----

  app.get('/info', async (c) => c.json(await run((e) => e.info())))

  app.get('/challenge', async (c) => {
    const stop = limited(c, challengeLimit, limitKey(clientAddress(c, deps.cfg)))
    if (stop) return stop
    return c.json(await deps.botCheck.challenge())
  })

  /**
   * The two public forms (security review F4): the bot check comes first, so junk without a solved proof of work
   * counts against nothing. A repeat from the same browser for the same name and kind replaces its own pending request
   * (owner): it adds no row, so no limit applies to it. Anything else meets the per-address limit (an IPv6 address by
   * its /64) and the ceiling for everyone; both are only looked at here and used up only by requests actually stored.
   * A filled honeypot skips all of it: the engine answers it like a success and stores nothing.
   */
  async function form(c: Context, submit: (e: SignupEngine, b: Record<string, unknown>) => { ticket: string }, what: RequestKind) {
    const b = await body(c)
    const honeypot = !!b.website
    const address = `${what}:${limitKey(clientAddress(c, deps.cfg))}`
    if (!honeypot) {
      if (!(await deps.botCheck.verify(typeof b.altcha === 'string' ? b.altcha : ''))) {
        throw new SignupError('bot_check_failed', 'The bot check failed: try again')
      }
      const repeat = createSignupEngine(deps.store.read(), engineDeps).wouldReplace(what, b)
      if (!repeat) {
        const stop = ceiling(c, formLimit, address) ?? ceiling(c, formAllLimit, what)
        if (stop) return stop
      }
    }
    const before = deps.store.read().requests.length
    const out = await run((e) => submit(e, b))
    if (deps.store.read().requests.length > before) {
      formLimit.hit(address)
      formAllLimit.hit(what)
      log(`signup: ${what} request created`)
    }
    return c.json(out)
  }

  app.post('/', (c) => form(c, (e, b) => e.submit(b as never), 'signup'))
  app.post('/reset', (c) => form(c, (e, b) => e.requestReset(b as never), 'reset'))

  /** The ticket routes: the ticket travels in the body, never in the address. */
  function ticketRoute<R>(fn: (e: SignupEngine, ticket: string) => R, event?: string) {
    return async (c: Context) => {
      const stop = limited(c, ticketLimit, limitKey(clientAddress(c, deps.cfg)))
      if (stop) return stop
      const b = await body(c)
      const ticket = typeof b.ticket === 'string' ? b.ticket : ''
      const out = await run((e) => fn(e, ticket))
      if (event) log(`signup: ${event}`)
      return out === undefined ? c.body(null, 204) : c.json(out as object)
    }
  }
  app.post('/status', ticketRoute((e, t) => e.status(t)))

  /**
   * The waiting device's live status (security review 6): the ticket in the body, as for /status; the stream says only
   * "changed" when this request's public status changes, and the device then asks /status.
   */
  app.post('/events', async (c) => {
    const address = limitKey(clientAddress(c, deps.cfg))
    const stop = limited(c, ticketLimit, address)
    if (stop) return stop
    const b = await body(c)
    return events.ticketStream(c, typeof b.ticket === 'string' ? b.ticket : '', address)
  })
  app.post('/claim', ticketRoute((e, t) => e.claim(t)))
  app.post('/done', ticketRoute((e, t) => e.done(t), 'a person finished setting up'))
  app.post('/withdraw', ticketRoute((e, t) => e.withdraw(t), 'a request was withdrawn'))
  app.post('/new-link', ticketRoute((e, t) => e.askNewLink(t), 'a person asked for a new set-up link'))

  // ---- administrators ----

  app.use('/admin/*', async (c, next) => {
    const who = await deps.checkAdmin(c.req.header('authorization'))
    if (!who.ok) {
      const code: SignupErrorCode = who.reason
      return c.json(errorBody(code, code === 'unavailable' ? 'Jellyfin could not be asked' : 'An administrator must be signed in'), SIGNUP_ERROR_STATUS[code] as 401)
    }
    const stop = limited(c, adminLimit, who.userId)
    if (stop) return stop
    c.set('admin', who.userId)
    await next()
  })

  app.get('/admin/count', async (c) => c.json(await run((e) => e.admin.count())))

  /** The admin panel's live channel: "changed" with the data's revision; the panel refetches its lists. */
  app.get('/admin/events', async (c) => events.adminStream(c, c.req.header('authorization'), c.get('admin'), limitKey(clientAddress(c, deps.cfg))))

  app.get('/admin/requests', async (c) => {
    const raw = c.req.query('state')
    const states = raw ? raw.split(',').map((s) => s.trim()).filter(Boolean) : []
    if (!states.every((s) => SIGNUP_STATES.includes(s as SignupState))) throw new SignupError('invalid', 'Unknown state')
    return c.json(await run((e) => e.admin.list(states as SignupState[])))
  })

  type AdminOp = 'begin' | 'progress' | 'approve' | 'abandon' | 'reject' | 'link' | 'renew' | 'mail'
  const ops: Record<AdminOp, (e: SignupEngine, me: string, id: string, b: Record<string, unknown>) => unknown> = {
    begin: (e, me, id, b) => e.admin.begin(me, id, b as never),
    progress: (e, me, id, b) => e.admin.progress(me, id, b as never),
    approve: (e, me, id, b) => e.admin.approve(me, id, b as never),
    abandon: (e, me, id) => e.admin.abandon(me, id),
    reject: (e, me, id, b) => e.admin.reject(me, id, b as never),
    link: (e, me, id, b) => e.admin.link(me, id, b as never),
    renew: (e, me, id, b) => e.admin.renew(me, id, b as never),
    mail: (e, me, id) => e.admin.resendMail(me, id),
  }
  for (const op of Object.keys(ops) as AdminOp[]) {
    app.post(`/admin/requests/:id/${op}`, async (c) => {
      const id = c.req.param('id')
      const me = c.get('admin')
      const b = await body(c)
      const out = await run((e) => ops[op](e, me, id, b))
      // Request id and administrator id only: never names, notes, tickets or passwords (plan 7.5).
      if (op !== 'link') log(`signup: ${op} ${id} by ${me}`)
      else log(`signup: new set-up link for ${id} by ${me}`)
      return c.json(out as object)
    })
  }

  app.delete('/admin/requests/:id', async (c) => {
    const id = c.req.param('id')
    const me = c.get('admin')
    await run((e) => e.admin.remove(me, id))
    log(`signup: removed ${id} by ${me}`)
    return c.body(null, 204)
  })

  app.get('/admin/settings', async (c) => c.json(await run((e) => e.admin.getSettings())))
  app.put('/admin/settings', async (c) => {
    const b = await body(c)
    const out = await run((e) => e.admin.putSettings(b))
    log(`signup: settings changed by ${c.get('admin')}`)
    return c.json(out)
  })

  return app
}
