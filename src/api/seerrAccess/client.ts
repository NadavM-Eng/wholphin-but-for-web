// HTTP client for Seerr access on our own server (/wh-api/seerr-access): the viewer's ask and the administrator's connection and list, errors as SeerrAccessError.
import { followEvents } from '../signup/events'
import { SeerrAccessError, isSeerrAccessErrorCode } from './errors'
import type {
  AccessCount,
  AccessGrant,
  AccessRow,
  AccessState,
  MyAccess,
  SeerrAccessAdminApi,
  SeerrAccessViewerApi,
  SeerrConnection,
  SeerrKeyTest,
} from './types'

/** Same origin, so the app's connect-src 'self' covers it and no CORS is involved. */
export const SEERR_ACCESS_BASE = '/wh-api/seerr-access'

export interface SeerrAccessApi {
  viewer: SeerrAccessViewerApi
  admin: SeerrAccessAdminApi
}

export interface HttpSeerrAccessOptions {
  base?: string
  /**
   * The signed-in person's Jellyfin authorization header (`MediaBrowser Client=…, Token="…"`), read at call time;
   * null when signed out. The server takes only the token from it and decides from Jellyfin who the person is and
   * whether they are an administrator.
   */
  authorization: () => string | null
  fetchImpl?: typeof fetch
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE'

export function createHttpSeerrAccessApi(opts: HttpSeerrAccessOptions): SeerrAccessApi {
  const base = (opts.base ?? SEERR_ACCESS_BASE).replace(/\/+$/, '')
  const doFetch = opts.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init))

  async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
    const auth = opts.authorization()
    if (!auth) throw new SeerrAccessError('unauthorized', 'Not signed in')
    const headers: Record<string, string> = { Accept: 'application/json', Authorization: auth }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    let res: Response
    try {
      res = await doFetch(base + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        // The server uses no cookies; Seerr's or other services' cookies on this host name stay out of it.
        credentials: 'omit',
        cache: 'no-store',
      })
    } catch (e) {
      throw new SeerrAccessError('network', e instanceof Error ? e.message : 'Network error')
    }
    if (res.status === 204) return undefined as T
    let data: unknown = null
    let json = false
    try {
      data = await res.json()
      json = true
    } catch {
      // not JSON: handled below
    }
    // A missing route can come back as the app's index.html with 200 (the dev server and static.ts fall back to it).
    if (res.ok && !json) throw new SeerrAccessError('not_found', `Not an answer of the Seerr access API (HTTP ${res.status})`, 404)
    if (!res.ok) {
      const err = data as { code?: unknown; message?: unknown } | null
      const code = isSeerrAccessErrorCode(err?.code) ? err.code : res.status === 404 ? 'not_found' : 'unknown'
      const message = typeof err?.message === 'string' ? err.message : `HTTP ${res.status}`
      const after = Number(res.headers.get('retry-after'))
      throw new SeerrAccessError(code, message, res.status, Number.isFinite(after) && after > 0 ? Math.round(after) : null)
    }
    return data as T
  }

  const ask = (id: string) => `/admin/asks/${encodeURIComponent(id)}`

  return {
    viewer: {
      mine: () => request<MyAccess>('GET', '/mine'),
      ask: (note?: string) => request<MyAccess>('POST', '/ask', note ? { note } : {}),
      cancel: () => request<MyAccess>('DELETE', '/mine'),
    },
    admin: {
      getConnection: (check?: boolean) => request<SeerrConnection>('GET', `/admin/connection${check ? '?check=1' : ''}`),
      testKey: (apiKey: string) => request<SeerrKeyTest>('POST', '/admin/connection/test', { apiKey }),
      saveKey: (apiKey: string) => request<SeerrConnection>('PUT', '/admin/connection', { apiKey }),
      removeKey: () => request<SeerrConnection>('DELETE', '/admin/connection'),
      count: () => request<AccessCount>('GET', '/admin/count'),
      list: (states?: AccessState[]) =>
        request<AccessRow[]>('GET', `/admin/asks${states?.length ? `?state=${states.map(encodeURIComponent).join(',')}` : ''}`),
      approve: (id: string) => request<AccessRow>('POST', `${ask(id)}/approve`, {}),
      decline: (id: string, o?: { reason?: string }) => request<AccessRow>('POST', `${ask(id)}/decline`, o?.reason ? { reason: o.reason } : {}),
      remove: (id: string) => request<void>('DELETE', ask(id)),
      grant: (jellyfinUserId: string) => request<AccessGrant>('POST', '/admin/grant', { jellyfinUserId }),
      events: (onChange: (rev: number) => void, signal: AbortSignal, onStatus?: (live: boolean) => void) =>
        followEvents({
          open: (s) => {
            const auth = opts.authorization()
            // signed out: answered like a refusal, so the loop backs off until someone signs in again
            if (!auth) return Promise.resolve(new Response(null, { status: 401 }))
            return doFetch(base + '/admin/events', { headers: { Accept: 'text/event-stream', Authorization: auth }, credentials: 'omit', cache: 'no-store', signal: s })
          },
          onEvent: (event, data) => {
            if (event !== 'changed') return
            try {
              const rev: unknown = (JSON.parse(data) as { rev?: unknown }).rev
              if (typeof rev === 'number') onChange(rev)
            } catch {
              // not ours: ignored
            }
          },
          onStatus,
          signal,
        }),
    },
  }
}
