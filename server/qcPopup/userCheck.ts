// Who is asking: the token from the app's Jellyfin Authorization header, asked of Jellyfin's /Users/Me (id, name, administrator, disabled, has a password); answers for working tokens are cached 60 s unless a fresh check is asked for.
import { createHash } from 'node:crypto'
import { tokenFromAuthorization } from '../adminCheck.ts'

export type UserCheckResult =
  | {
      ok: true
      userId: string
      name: string
      isAdmin: boolean
      /** Jellyfin's HasPassword: false for an account anyone can sign in to (a guest), which may not act in Seerr (security review 9, M4). */
      hasPassword: boolean
    }
  | { ok: false; reason: 'unauthorized' | 'forbidden' | 'unavailable' }

export interface UserCheckOptions {
  /** Where this server reaches Jellyfin, no trailing slash. */
  jellyfinUrl: string
  fetchImpl?: typeof fetch
  now?: () => number
  timeoutMs?: number
}

const CACHE_MS = 60_000
const CACHE_MAX = 500

/**
 * Security review 4, Q7: a check of its own, not a loosened admin check (the admin routes keep theirs). Only working
 * tokens are cached, under a SHA-256 of the token, never the token itself; the cache is bounded.
 */
export function createUserCheck(opts: UserCheckOptions) {
  const doFetch = opts.fetchImpl ?? fetch
  const now = opts.now ?? Date.now
  const base = opts.jellyfinUrl.replace(/\/+$/, '')
  const cache = new Map<string, { userId: string; name: string; isAdmin: boolean; hasPassword: boolean; until: number }>()

  /** `fresh`: ask Jellyfin now, past the cache (writes, security review 9, S4); a working answer is cached again. */
  return async function checkUser(authorization: string | undefined | null, o: { fresh?: boolean } = {}): Promise<UserCheckResult> {
    const token = tokenFromAuthorization(authorization)
    if (!token) return { ok: false, reason: 'unauthorized' }
    const key = createHash('sha256').update(token).digest('hex')
    const t = now()
    const hit = cache.get(key)
    if (hit && hit.until > t && !o.fresh) return { ok: true, userId: hit.userId, name: hit.name, isAdmin: hit.isAdmin, hasPassword: hit.hasPassword }
    if (hit) cache.delete(key)

    let res: Response
    try {
      res = await doFetch(`${base}/Users/Me`, {
        headers: { Authorization: `MediaBrowser Token="${token}"`, Accept: 'application/json' },
        signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
        redirect: 'error',
      })
    } catch {
      return { ok: false, reason: 'unavailable' }
    }
    if (res.status === 401) return { ok: false, reason: 'unauthorized' }
    if (!res.ok) return { ok: false, reason: res.status === 403 ? 'forbidden' : 'unavailable' }
    let me: { Id?: unknown; Name?: unknown; HasPassword?: unknown; Policy?: { IsAdministrator?: unknown; IsDisabled?: unknown } }
    try {
      me = (await res.json()) as typeof me
    } catch {
      return { ok: false, reason: 'unavailable' }
    }
    const userId = typeof me.Id === 'string' ? me.Id.replace(/-/g, '').toLowerCase() : ''
    if (!/^[0-9a-f]{32}$/.test(userId) || typeof me.Name !== 'string' || !me.Name) return { ok: false, reason: 'unavailable' }
    if (me.Policy?.IsDisabled === true) return { ok: false, reason: 'forbidden' }
    // anything but a plain true is "not an administrator" for the admin routes; here the safe side is the other one:
    // no policy at all means no pop-up (Q2)
    const isAdmin = me.Policy?.IsAdministrator !== false
    // only a plain true counts as having a password
    const hasPassword = me.HasPassword === true
    if (cache.size >= CACHE_MAX) {
      for (const [k, v] of cache) if (v.until <= t) cache.delete(k)
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string)
    }
    cache.set(key, { userId, name: me.Name, isAdmin, hasPassword, until: t + CACHE_MS })
    return { ok: true, userId, name: me.Name, isAdmin, hasPassword }
  }
}

export type UserCheck = ReturnType<typeof createUserCheck>
