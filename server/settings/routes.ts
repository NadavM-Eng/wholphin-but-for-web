// The /wh-api/settings routes: the defaults for any signed-in Jellyfin user, and the administrator's catalog of defaults and presets; same-origin JSON, size caps and limits, errors as { code, message }.
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { Catalog, DefaultsAnswer } from '../../src/api/settingsCatalog/types.ts'
import type { AdminCheck } from '../adminCheck.ts'
import type { ServerConfig } from '../config.ts'
import type { JsonStore } from '../dataStore.ts'
import type { createUserCheck } from '../qcPopup/userCheck.ts'
import { clientAddress } from '../requestInfo.ts'
import { sameOriginJson } from '../sameOriginJson.ts'
import { createRateLimiter, limitKey, type RateLimiter } from '../signup/rateLimit.ts'
import { CatalogError, putDefault, putPreset, removeDefault, removePreset } from './catalog.ts'

export { SETTINGS_MOUNT } from '../../src/api/settingsCatalog/types.ts'

const BODY_MAX = 16 * 1024
const MIN = 60_000

export interface SettingsRouteDeps {
  cfg: Pick<ServerConfig, 'trustProxy'>
  store: JsonStore<Catalog>
  checkAdmin: AdminCheck
  checkUser: ReturnType<typeof createUserCheck>
  now?: () => number
  log?: (line: string) => void
  limits?: Partial<Record<'read' | 'readAddress' | 'authFails' | 'admin', number>>
}

type Env = { Variables: { admin: string } }

const errorBody = (code: string, message: string) => ({ code, message })

export function createSettingsRoutes(deps: SettingsRouteDeps): Hono<Env> {
  const now = deps.now ?? Date.now
  const log = deps.log ?? ((line: string) => console.log(line))
  const limiter = (limit: number): RateLimiter => createRateLimiter([{ limit, windowMs: MIN }], now)
  // a sign-in, a return to the tab every 30 s at most: far below this for any person
  const readLimit = limiter(deps.limits?.read ?? 60)
  // a whole home shares one address: several devices, each asking at most twice a minute
  const readAddressLimit = limiter(deps.limits?.readAddress ?? 240)
  // tokens Jellyfin does not know, per address (the pop-up routes' rule): guessing costs time
  const authFails = limiter(deps.limits?.authFails ?? 20)
  const adminLimit = limiter(deps.limits?.admin ?? 120)
  const app = new Hono<Env>()

  app.onError((err, c) => {
    if (err instanceof CatalogError) return c.json(errorBody(err.code, err.message), err.status)
    console.error('settings: request failed:', err instanceof Error ? err.message : err)
    return c.json(errorBody('internal', 'Something went wrong'), 500)
  })

  app.use(async (c, next) => {
    c.header('cache-control', 'no-store')
    await next()
  })
  app.use(sameOriginJson(deps.cfg))
  app.use(bodyLimit({ maxSize: BODY_MAX, onError: (c) => c.json(errorBody('too_large', 'Request too large'), 413) }))

  const refuse = (c: Context, l: RateLimiter, key: string) => {
    const r = l.hit(key)
    if (r.ok) return null
    c.header('retry-after', String(r.retryAfterS))
    return c.json(errorBody('rate_limited', 'Too many requests: try again later'), 429)
  }

  async function body(c: Context): Promise<Record<string, unknown>> {
    let v: unknown
    try {
      v = await c.req.json()
    } catch {
      throw new CatalogError('invalid', 'Not valid JSON')
    }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new CatalogError('invalid', 'Send a JSON object')
    return v as Record<string, unknown>
  }

  // ---- any signed-in person: the defaults only (no presets, nothing about anyone) ----

  app.get('/defaults', async (c) => {
    const address = limitKey(clientAddress(c, deps.cfg))
    const blocked = authFails.blocked(address)
    if (!blocked.ok) {
      c.header('retry-after', String(blocked.retryAfterS))
      return c.json(errorBody('rate_limited', 'Too many requests: try again later'), 429)
    }
    const byAddress = refuse(c, readAddressLimit, address)
    if (byAddress) return byAddress
    const who = await deps.checkUser(c.req.header('authorization'))
    if (!who.ok) {
      if (who.reason === 'unauthorized') authFails.hit(address)
      const status = who.reason === 'unavailable' ? 503 : who.reason === 'forbidden' ? 403 : 401
      return c.json(errorBody(who.reason, who.reason === 'unavailable' ? 'Jellyfin could not be asked' : 'Sign in first'), status)
    }
    const stop = refuse(c, readLimit, who.userId)
    if (stop) return stop
    const cat = deps.store.read()
    // values only: who set a default is for administrators
    const defaults: DefaultsAnswer['defaults'] = {}
    for (const [k, d] of Object.entries(cat.defaults)) defaults[k] = { v: d.v, at: d.at, everyone: d.everyone }
    return c.json({ defaults, updatedAt: cat.updatedAt } satisfies DefaultsAnswer)
  })

  // ---- the administrator ----

  app.use('/admin/*', async (c, next) => {
    const who = await deps.checkAdmin(c.req.header('authorization'))
    if (!who.ok) {
      const status = who.reason === 'unavailable' ? 503 : who.reason === 'forbidden' ? 403 : 401
      return c.json(errorBody(who.reason, who.reason === 'unavailable' ? 'Jellyfin could not be asked' : 'An administrator must be signed in'), status)
    }
    const stop = refuse(c, adminLimit, who.userId)
    if (stop) return stop
    c.set('admin', who.userId)
    await next()
  })

  app.get('/admin/catalog', (c) => c.json(deps.store.read()))

  /** Every change: the key or preset id and who, never values (they are not personal, but the log stays short). */
  const change = async (c: Context<Env>, what: string, fn: (cat: Catalog, t: number) => void) => {
    const t = now()
    await deps.store.mutate((cat) => fn(cat, t))
    log(`settings: ${what} by ${c.get('admin')}`)
    return c.json(deps.store.read())
  }

  app.put('/admin/defaults/:key', async (c) => {
    const key = c.req.param('key')
    const b = await body(c)
    return change(c, `default ${key} set${b.everyone === true ? ' for everyone' : ''}`, (cat, t) => putDefault(cat, key, b, t, c.get('admin')))
  })
  app.delete('/admin/defaults/:key', async (c) => {
    const key = c.req.param('key')
    return change(c, `default ${key} removed`, (cat, t) => removeDefault(cat, key, t))
  })
  app.put('/admin/presets/:id', async (c) => {
    const id = c.req.param('id')
    const b = await body(c)
    return change(c, `preset ${id} saved`, (cat, t) => putPreset(cat, id, b, t, c.get('admin')))
  })
  app.delete('/admin/presets/:id', async (c) => {
    const id = c.req.param('id')
    return change(c, `preset ${id} removed`, (cat, t) => removePreset(cat, id, t))
  })

  return app
}
