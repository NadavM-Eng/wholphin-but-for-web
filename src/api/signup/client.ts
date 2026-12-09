// HTTP client for the sign-up API (/wh-api/signup on our own server): one function per route, errors as SignupError.
import { SignupError, isSignupErrorCode } from './errors'
import { followEvents } from './events'
import type {
  ApproveBody,
  BeginBody,
  LinkBody,
  LinkResult,
  ProgressBody,
  RejectBody,
  RenewBody,
  ResetSubmitBody,
  SignupApi,
  SignupChallenge,
  SignupClaim,
  SignupCount,
  SignupInfo,
  SignupRow,
  SignupSettings,
  SignupState,
  SignupStatus,
  SignupSubmitBody,
} from './types'

/** Same origin, so the app's connect-src 'self' covers it and no CORS is involved. */
export const SIGNUP_BASE = '/wh-api/signup'

export interface HttpSignupOptions {
  base?: string
  /**
   * The admin panel's Jellyfin authorization header (`MediaBrowser Client=…, Token="…"`), read at call time;
   * null when signed out. The server takes only the token from it. Never sent on the public routes.
   */
  adminAuthorization: () => string | null
  fetchImpl?: typeof fetch
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE'

export function createHttpSignupApi(opts: HttpSignupOptions): SignupApi {
  const base = (opts.base ?? SIGNUP_BASE).replace(/\/+$/, '')
  const doFetch = opts.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init))

  async function request<T>(method: Method, path: string, body?: unknown, asAdmin = false): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (asAdmin) {
      const auth = opts.adminAuthorization()
      if (!auth) throw new SignupError('unauthorized', 'Not signed in')
      headers.Authorization = auth
    }
    let res: Response
    try {
      res = await doFetch(base + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        // The server uses no cookies; other services' cookies on this host name stay out of it.
        credentials: 'omit',
        cache: 'no-store',
      })
    } catch (e) {
      throw new SignupError('network', e instanceof Error ? e.message : 'Network error')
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
    // A missing route can come back as the app's index.html with 200 (the dev server and static.ts fall back to it):
    // that is not an answer of this API (agreed with the admin panel, 2026-12-08).
    if (res.ok && !json) throw new SignupError('unknown', `Not an answer of the sign-up API (HTTP ${res.status})`, res.status)
    if (!res.ok) {
      const err = data as { code?: unknown; message?: unknown } | null
      const raw = err?.code
      const code = isSignupErrorCode(raw) ? raw : 'unknown'
      const message = typeof err?.message === 'string' ? err.message : `HTTP ${res.status}`
      // the real wait, for "Try again in 40 minutes" (seconds, as the server sends it)
      const after = Number(res.headers.get('retry-after'))
      throw new SignupError(code, message, res.status, Number.isFinite(after) && after > 0 ? Math.round(after) : null)
    }
    return data as T
  }

  const id = (rid: string) => `/admin/requests/${encodeURIComponent(rid)}`

  return {
    info: () => request<SignupInfo>('GET', '/info'),
    challenge: () => request<SignupChallenge>('GET', '/challenge'),
    submit: (body: SignupSubmitBody) => request<{ ticket: string }>('POST', '', body),
    requestReset: (body: ResetSubmitBody) => request<{ ticket: string }>('POST', '/reset', body),
    status: (ticket: string) => request<SignupStatus>('POST', '/status', { ticket }),
    claim: (ticket: string) => request<SignupClaim>('POST', '/claim', { ticket }),
    done: (ticket: string) => request<void>('POST', '/done', { ticket }),
    withdraw: (ticket: string) => request<void>('POST', '/withdraw', { ticket }),
    askNewLink: (ticket: string) => request<void>('POST', '/new-link', { ticket }),
    events: (ticket: string, onChange: () => void, signal: AbortSignal, onStatus?: (up: boolean) => void) =>
      followEvents({
        open: (s) =>
          doFetch(base + '/events', {
            method: 'POST',
            headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' },
            body: JSON.stringify({ ticket }),
            credentials: 'omit',
            cache: 'no-store',
            signal: s,
          }),
        onEvent: (event) => {
          if (event === 'changed') onChange()
        },
        onStatus,
        signal,
        // the server no longer knows the ticket: retrying will not change that
        stopOn: (status) => status === 404 || status === 400,
      }),
    admin: {
      count: () => request<SignupCount>('GET', '/admin/count', undefined, true),
      list: (states?: readonly SignupState[]) =>
        request<SignupRow[]>('GET', `/admin/requests${states?.length ? `?state=${states.map(encodeURIComponent).join(',')}` : ''}`, undefined, true),
      begin: (rid: string, body: BeginBody) => request<SignupRow>('POST', `${id(rid)}/begin`, body, true),
      progress: (rid: string, body: ProgressBody) => request<SignupRow>('POST', `${id(rid)}/progress`, body, true),
      approve: (rid: string, body: ApproveBody) => request<SignupRow>('POST', `${id(rid)}/approve`, body, true),
      abandon: (rid: string) => request<SignupRow>('POST', `${id(rid)}/abandon`, {}, true),
      reject: (rid: string, body: RejectBody) => request<SignupRow>('POST', `${id(rid)}/reject`, body, true),
      link: (rid: string, body: LinkBody) => request<LinkResult>('POST', `${id(rid)}/link`, body, true),
      renew: (rid: string, body: RenewBody) => request<SignupRow>('POST', `${id(rid)}/renew`, body, true),
      resendMail: (rid: string) => request<SignupRow>('POST', `${id(rid)}/mail`, {}, true),
      remove: (rid: string) => request<void>('DELETE', id(rid), undefined, true),
      getSettings: () => request<SignupSettings>('GET', '/admin/settings', undefined, true),
      putSettings: (settings: SignupSettings) => request<SignupSettings>('PUT', '/admin/settings', settings, true),
      events: (onChange: (rev: number) => void, signal: AbortSignal, onStatus?: (up: boolean) => void) =>
        followEvents({
          open: (s) => {
            const auth = opts.adminAuthorization()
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
