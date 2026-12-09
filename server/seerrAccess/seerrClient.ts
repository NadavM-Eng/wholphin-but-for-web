// The one way our server calls Seerr with its key: SEERR_URL only, no redirects, a time limit, a bounded answer, request headers built from scratch, and the acting Seerr user always named.
import { isMintedActor, type SeerrActor } from './actor.ts'

/** Design: docs/spec/auth/seerr-no-sign-in-plan.md 2; security review 9, M1 to M3. */

export type SeerrMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'

export interface SeerrCallInit {
  method?: SeerrMethod
  query?: URLSearchParams
  /** Sent as JSON; built by the caller from known fields only. */
  body?: unknown
  /** The viewer's Accept-Language, already checked (acceptLanguage below), for titles in their language. */
  acceptLanguage?: string | null
  /** A key to try instead of the stored one (the admin panel's "Test"); never kept. */
  key?: string
}

export interface SeerrAnswer {
  status: number
  /** The parsed JSON answer, or null (204, or an error without JSON). */
  data: unknown
}

/** Seerr could not be asked or did not answer properly. Messages never hold the key, headers or the answer. */
export class SeerrUnavailable extends Error {
  readonly reason: 'no_key' | 'unreachable' | 'timeout' | 'redirect' | 'not_json' | 'too_large'
  constructor(reason: SeerrUnavailable['reason']) {
    super(`Seerr: ${reason}`)
    this.name = 'SeerrUnavailable'
    this.reason = reason
  }
}

export interface SeerrClientOptions {
  /** SEERR_URL as config.ts trimmed it (no trailing slash, no /api/v1). */
  baseUrl: string
  /** The current key: the environment's, else the one sealed in DATA_DIR; null when none works. */
  key: () => string | null
  timeoutMs: number
  maxAnswerBytes?: number
  fetchImpl?: typeof fetch
}

const PATH_RE = /^\/[A-Za-z0-9_\-/]*$/
const LANG_RE = /^[A-Za-z0-9,;=.\- *]{1,100}$/

/** A browser's Accept-Language, when it is plain enough to pass on; null otherwise. */
export function acceptLanguage(raw: string | undefined | null): string | null {
  const v = raw?.trim()
  return v && LANG_RE.test(v) ? v : null
}

async function readBounded(res: Response, max: number): Promise<string> {
  if (!res.body) return ''
  const reader = res.body.getReader()
  const parts: Uint8Array[] = []
  let seen = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    seen += value.byteLength
    if (seen > max) {
      await reader.cancel().catch(() => undefined)
      throw new SeerrUnavailable('too_large')
    }
    parts.push(value)
  }
  return Buffer.concat(parts).toString('utf8')
}

export function createSeerrClient(opts: SeerrClientOptions) {
  const doFetch = opts.fetchImpl ?? fetch
  const base = new URL(opts.baseUrl)
  const prefix = base.pathname.replace(/\/+$/, '')
  const maxAnswer = opts.maxAnswerBytes ?? 4 * 1024 * 1024

  /** `path` is below /api/v1, e.g. `/movie/603`; it is checked here again, whoever built it. */
  async function call(actor: SeerrActor, path: string, init: SeerrCallInit = {}): Promise<SeerrAnswer> {
    if (!isMintedActor(actor)) throw new Error('Seerr calls need a minted actor')
    if (!PATH_RE.test(path) || path.includes('//') || path.split('/').some((s) => s === '.' || s === '..')) throw new Error('Bad Seerr path')
    const key = init.key ?? opts.key()
    if (!key) throw new SeerrUnavailable('no_key')
    const url = new URL(`${base.origin}${prefix}/api/v1${path}`)
    if (init.query) url.search = init.query.toString()
    // the target never comes from a request: same origin and prefix as SEERR_URL, or nothing is sent
    if (url.origin !== base.origin || !url.pathname.startsWith(`${prefix}/api/v1/`)) throw new Error('Bad Seerr path')

    const method = init.method ?? 'GET'
    // M3: built from scratch, nothing of the browser's request is copied
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Api-Key': key,
      // never empty, never missing: without it Seerr acts as its owner (auth.ts L16-20)
      'X-Api-User': String(actor.seerrUserId),
    }
    if (init.body !== undefined) headers['Content-Type'] = 'application/json'
    const lang = acceptLanguage(init.acceptLanguage)
    if (lang) headers['Accept-Language'] = lang

    let res: Response
    try {
      res = await doFetch(url, {
        method,
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        // M1: Node's fetch would carry X-Api-Key to another host on a redirect
        redirect: 'manual',
        signal: AbortSignal.timeout(opts.timeoutMs),
      })
    } catch (e) {
      throw new SeerrUnavailable(e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'timeout' : 'unreachable')
    }
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel().catch(() => undefined)
      throw new SeerrUnavailable('redirect')
    }
    let text: string
    try {
      text = await readBounded(res, maxAnswer)
    } catch (e) {
      if (e instanceof SeerrUnavailable) throw e
      throw new SeerrUnavailable(e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'unreachable')
    }
    if (res.status === 204 || text === '') return { status: res.status, data: null }
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      if (res.ok) throw new SeerrUnavailable('not_json')
      data = null
    }
    return { status: res.status, data }
  }

  return { call }
}

export type SeerrClient = ReturnType<typeof createSeerrClient>
