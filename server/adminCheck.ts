// Who is asking: takes only the token from the app's Jellyfin Authorization header and asks Jellyfin's /Users/Me whether it belongs to an administrator (a yes is cached for 60 s).
import { createHash } from 'node:crypto'

export type AdminCheckResult = { ok: true; userId: string } | { ok: false; reason: 'unauthorized' | 'forbidden' | 'unavailable' }

export interface AdminCheckOptions {
  /** Where this server reaches Jellyfin (JELLYFIN_INTERNAL_URL, else JELLYFIN_URL), no trailing slash. */
  jellyfinUrl: string
  fetchImpl?: typeof fetch
  now?: () => number
  timeoutMs?: number
}

const CACHE_MS = 60_000
const CACHE_MAX = 200

/**
 * The token from `Authorization: MediaBrowser …, Token="…"` (the admin panel sends the app's own header). Only the
 * token is used: Jellyfin renames the stored device when a request's Device or Version differ (AuthorizationContext.cs:152-178).
 */
export function tokenFromAuthorization(header: string | undefined | null): string | null {
  if (!header) return null
  const m = /^\s*(?:MediaBrowser|Emby)\s+(.*)$/i.exec(header)
  if (!m) return null
  const t = /(?:^|,)\s*Token\s*=\s*"([^"]*)"/i.exec(m[1])
  const token = t?.[1]?.trim()
  // Jellyfin tokens are 32 hex characters; anything outside a sane size is not sent on.
  return token && token.length >= 16 && token.length <= 128 && /^[\w.-]+$/.test(token) ? token : null
}

/** Jellyfin ids come with or without dashes; the panel and the store use the 32-character form. */
function normalizeId(id: unknown): string | null {
  if (typeof id !== 'string') return null
  const hex = id.replace(/-/g, '').toLowerCase()
  return /^[0-9a-f]{32}$/.test(hex) ? hex : null
}

export function createAdminCheck(opts: AdminCheckOptions) {
  const doFetch = opts.fetchImpl ?? fetch
  const now = opts.now ?? Date.now
  const base = opts.jellyfinUrl.replace(/\/+$/, '')
  // SHA-256 of the token -> administrator id, until. Only yes answers are kept; the token itself never is.
  const cache = new Map<string, { userId: string; until: number }>()

  return async function checkAdmin(authorization: string | undefined | null): Promise<AdminCheckResult> {
    const token = tokenFromAuthorization(authorization)
    if (!token) return { ok: false, reason: 'unauthorized' }
    const key = createHash('sha256').update(token).digest('hex')
    const t = now()
    const hit = cache.get(key)
    if (hit && hit.until > t) return { ok: true, userId: hit.userId }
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
    let me: { Id?: unknown; Policy?: { IsAdministrator?: unknown; IsDisabled?: unknown } }
    try {
      me = (await res.json()) as typeof me
    } catch {
      return { ok: false, reason: 'unavailable' }
    }
    const userId = normalizeId(me.Id)
    if (!userId || me.Policy?.IsAdministrator !== true || me.Policy?.IsDisabled === true) return { ok: false, reason: 'forbidden' }
    if (cache.size >= CACHE_MAX) {
      for (const [k, v] of cache) if (v.until <= t) cache.delete(k)
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string)
    }
    cache.set(key, { userId, until: t + CACHE_MS })
    return { ok: true, userId }
  }
}

export type AdminCheck = ReturnType<typeof createAdminCheck>
