// /wh-api/seerr/*: Request content for a signed-in viewer without a Seerr sign-in; our server checks their Jellyfin token, finds their own Seerr account, and asks Seerr as that account, only what the allowlist names.
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { SeerrConnectionState } from '../../src/api/seerrAccess/types.ts'
import type { UserCheckResult } from '../qcPopup/userCheck.ts'
import { clientAddress } from '../requestInfo.ts'
import { sameOriginJson } from '../sameOriginJson.ts'
import { createRateLimiter, limitKey } from '../signup/rateLimit.ts'
import type { SeerrActor } from './actor.ts'
import { SeerrUnavailable, type SeerrClient } from './seerrClient.ts'
import type { UserDirectory } from './userDirectory.ts'
import { viewerActor } from './viewerActor.ts'
import { buildCreateBody, buildEditBody, buildQuery, findRule, hasPerm, isAdvanced, PERM, scrubUsers } from './viewerRules.ts'

/**
 * Design: docs/spec/auth/seerr-no-sign-in-plan.md 2; security review 9 (M1 to M6, S1, S4, the low items). This module
 * never acts as Seerr's owner: it does not import ownerActor.ts (a test checks).
 */
export const SEERR_VIEWER_MOUNT = '/wh-api/seerr'

export interface ViewerRoutesOptions {
  cfg: { trustProxy: boolean }
  checkUser: (authorization: string | undefined, o?: { fresh?: boolean }) => Promise<UserCheckResult>
  client: SeerrClient
  directory: Pick<UserDirectory, 'match'>
  /** The connection check's state (checked again when it is a few minutes old). */
  connectionState: () => Promise<SeerrConnectionState>
  now?: () => number
  maxBodyBytes?: number
}

type Viewer = { jellyfinUserId: string; actor: SeerrActor; seerrUserId: number }

const WRITE = new Set(['POST', 'PUT', 'DELETE'])

export function createSeerrViewerRoutes(opts: ViewerRoutesOptions) {
  const now = opts.now ?? Date.now
  const maxBody = opts.maxBodyBytes ?? 64 * 1024
  const perAddress = createRateLimiter([{ limit: 300, windowMs: 60_000 }], now)
  const perViewer = createRateLimiter([{ limit: 120, windowMs: 60_000 }], now)
  const writesPerViewer = createRateLimiter([{ limit: 30, windowMs: 60_000 }], now)
  // tokens Jellyfin does not know, per address (/64): the same rule as the QR and settings routes
  const authFails = createRateLimiter([{ limit: 20, windowMs: 60_000 }], now)
  // the viewer's Seerr permissions, kept briefly for reads; writes read them fresh
  const perms = new Map<number, { value: number; until: number }>()

  const app = new Hono()

  const answer = (c: Context, status: number, body: unknown) => {
    c.header('cache-control', 'private, no-store')
    c.header('vary', 'Authorization')
    c.header('x-content-type-options', 'nosniff')
    return c.json(body, status as 200)
  }
  const refuse = (c: Context, status: number, code: string, message: string) => answer(c, status, { code, message })

  async function permissionsOf(v: Viewer, fresh: boolean): Promise<number | null> {
    const hit = perms.get(v.seerrUserId)
    if (!fresh && hit && hit.until > now()) return hit.value
    const me = await opts.client.call(v.actor, '/auth/me')
    const p = (me.data as { id?: unknown; permissions?: unknown } | null) ?? {}
    // the answer must be the account we named (S3, again per call that decides something)
    if (me.status !== 200 || p.id !== v.seerrUserId || !Number.isSafeInteger(p.permissions)) return null
    if (perms.size > 2000) perms.clear()
    perms.set(v.seerrUserId, { value: p.permissions as number, until: now() + 30_000 })
    return p.permissions as number
  }

  /** The stored request, read as the viewer, with whose it is and its state (M5: a 200 alone is no proof). */
  async function storedRequest(v: Viewer, id: number) {
    const r = await opts.client.call(v.actor, `/request/${id}`)
    if (r.status !== 200) return { status: r.status, data: r.data, request: null }
    const d = (r.data ?? {}) as { type?: unknown; status?: unknown; requestedBy?: { id?: unknown } }
    const type: 'movie' | 'tv' | null = d.type === 'movie' ? 'movie' : d.type === 'tv' ? 'tv' : null
    if (!type || typeof d.requestedBy?.id !== 'number' || typeof d.status !== 'number') return { status: 502, data: null, request: null }
    return { status: 200, data: null, request: { type, status: d.status, ownerId: d.requestedBy.id } }
  }

  app.use('*', sameOriginJson(opts.cfg))
  app.use('*', bodyLimit({ maxSize: maxBody, onError: (c) => refuse(c, 413, 'too_large', 'Too large') }))

  app.all('*', async (c) => {
    const method = c.req.method
    const url = new URL(c.req.url)
    const path = url.pathname.slice(SEERR_VIEWER_MOUNT.length) || '/'
    const found = findRule(method, path)
    if (!found) return refuse(c, 404, 'not_found', 'Not available here')
    const query = buildQuery(found.rule, url.searchParams)
    if (!query) return refuse(c, 400, 'invalid', 'Unexpected query')

    const address = limitKey(clientAddress(c, opts.cfg))
    const a = perAddress.hit(address)
    if (!a.ok) {
      c.header('retry-after', String(a.retryAfterS))
      return refuse(c, 429, 'rate_limited', 'Too many requests')
    }

    const isWrite = WRITE.has(method)
    const failed = authFails.blocked(address)
    if (!failed.ok) {
      c.header('retry-after', String(failed.retryAfterS))
      return refuse(c, 429, 'rate_limited', 'Too many requests')
    }
    // S4: a write asks Jellyfin now, past the cache
    const who = await opts.checkUser(c.req.header('authorization'), { fresh: isWrite })
    if (!who.ok) {
      if (who.reason === 'unauthorized') authFails.hit(address)
      if (who.reason === 'unavailable') return refuse(c, 503, 'unavailable', 'Jellyfin did not answer')
      return refuse(c, who.reason === 'unauthorized' ? 401 : 403, who.reason, 'Sign in again')
    }
    // M4: an account without a password (a guest) never acts in Seerr
    if (!who.hasPassword) return refuse(c, 403, 'no_password', 'This account cannot request content')
    const lim = perViewer.hit(who.userId)
    const wlim = isWrite ? writesPerViewer.hit(who.userId) : { ok: true as const }
    if (!lim.ok || !wlim.ok) {
      const after = !lim.ok ? lim.retryAfterS : !wlim.ok ? wlim.retryAfterS : 1
      c.header('retry-after', String(after))
      return refuse(c, 429, 'rate_limited', 'Too many requests')
    }

    let body: unknown
    if (isWrite && method !== 'DELETE') {
      // bodyLimit above cuts anything over the limit while it streams in
      const text = await c.req.text()
      try {
        body = JSON.parse(text)
      } catch {
        return refuse(c, 400, 'invalid', 'Send JSON')
      }
    }

    try {
      const state = await opts.connectionState()
      if (state === 'not_configured') return refuse(c, 503, 'not_configured', 'Request content is not set up')
      if (state === 'csrf_on' && isWrite) return refuse(c, 409, 'csrf_on', "Seerr's CSRF protection is on")
      if (state !== 'ok' && state !== 'csrf_on') return refuse(c, 503, 'seerr_unavailable', 'Request content is not available right now')

      const m = await opts.directory.match(who.userId)
      if (m.kind === 'none') return refuse(c, 403, 'no_seerr_account', 'No request account yet')
      if (m.kind === 'many') return refuse(c, 409, 'account_conflict', 'More than one request account')
      const v: Viewer = { jellyfinUserId: who.userId, actor: viewerActor(m.match), seerrUserId: m.match.seerrUserId }

      let sendBody: Record<string, unknown> | undefined
      const kind = found.rule.kind
      if (kind === 'own_quota' && found.id !== v.seerrUserId) return refuse(c, 403, 'forbidden', 'Only your own')
      if (kind === 'service' || kind === 'request_create' || kind === 'request_edit' || kind === 'request_delete') {
        const p = await permissionsOf(v, isWrite)
        if (p === null) return refuse(c, 503, 'seerr_unavailable', 'Request content is not available right now')
        const advanced = isAdvanced(p)
        if (kind === 'service' && !advanced) return refuse(c, 403, 'forbidden', 'Not available for this account')
        if (kind === 'request_create') {
          const b = buildCreateBody(body, advanced)
          if (!b) return refuse(c, 400, 'invalid', 'Not a request')
          sendBody = b
        }
        if (kind === 'request_edit' || kind === 'request_delete') {
          const stored = await storedRequest(v, found.id!)
          if (!stored.request) {
            // C2: Seerr's own words on a failure of its own can carry internal detail
            if (stored.status === 200 || stored.status >= 500) return refuse(c, 502, 'seerr_unavailable', 'Request content is not available right now')
            return answer(c, stored.status, scrubUsers(stored.data, v.seerrUserId) ?? { code: 'not_found', message: 'No such request' })
          }
          const manages = hasPerm(p, PERM.MANAGE_REQUESTS)
          const own = stored.request.ownerId === v.seerrUserId
          // M5: delete your own, or manage requests; edit your own while it waits (Seerr status 1), or manage requests
          if (kind === 'request_delete' && !own && !manages) return refuse(c, 403, 'not_own', 'Not your request')
          if (kind === 'request_edit' && !manages && !(own && stored.request.status === 1)) return refuse(c, 403, 'not_own', 'Not your request, or no longer waiting')
          if (kind === 'request_edit') {
            const b = buildEditBody(body, stored.request.type, advanced)
            if (!b) return refuse(c, 400, 'invalid', 'Not a request')
            sendBody = b
          }
        }
      }

      const res = await opts.client.call(v.actor, path, {
        method: found.rule.method,
        query,
        body: sendBody,
        acceptLanguage: c.req.header('accept-language'),
      })
      // C2: Seerr's own words on a failure of its own can carry internal detail
      if (res.status >= 500) return refuse(c, 502, 'seerr_unavailable', 'Request content is not available right now')
      // Seerr's 401 would read as "signed out" in the app; with our key it only means Seerr refused this account
      const status = res.status === 401 ? 403 : res.status
      if (status === 204 || res.data === null) {
        c.header('cache-control', 'private, no-store')
        c.header('vary', 'Authorization')
        return c.body(null, status === 204 ? 204 : (status as 200))
      }
      return answer(c, status, scrubUsers(res.data, v.seerrUserId))
    } catch (e) {
      if (e instanceof SeerrUnavailable) return refuse(c, e.reason === 'no_key' ? 503 : 502, e.reason === 'no_key' ? 'not_configured' : 'seerr_unavailable', 'Request content is not available right now')
      throw e
    }
  })

  return app
}
