// Tests of the sign-up HTTP client: routes, where the admin header goes, tickets in bodies, and error mapping.
import { describe, expect, it } from 'vitest'
import { createHttpSignupApi } from './client'
import { SignupError } from './errors'

interface Seen {
  url: string
  init: RequestInit
}

function fakeFetch(status: number, body: unknown, seen: Seen[]): typeof fetch {
  return (input: RequestInfo | URL, init?: RequestInit) => {
    seen.push({ url: String(input), init: init ?? {} })
    const text = body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body)
    return Promise.resolve(new Response(status === 204 ? null : text, { status, headers: { 'content-type': 'application/json' } }))
  }
}

const AUTH = 'MediaBrowser Client="Wholphin Web", Device="Edge", DeviceId="d1", Version="1", Token="secret"'

function header(init: RequestInit, name: string): string | undefined {
  return (init.headers as Record<string, string> | undefined)?.[name]
}

describe('sign-up HTTP client', () => {
  it('sends the admin header on admin routes only, and tickets in the body', async () => {
    const seen: Seen[] = []
    const api = createHttpSignupApi({ adminAuthorization: () => AUTH, fetchImpl: fakeFetch(200, { state: 'pending', username: null }, seen) })
    await api.status('tkt')
    await api.admin.list(['pending', 'unfinished'])
    expect(seen[0]?.url).toBe('/wh-api/signup/status')
    expect(seen[0]?.init.method).toBe('POST')
    expect(seen[0]?.init.body).toBe(JSON.stringify({ ticket: 'tkt' }))
    expect(header(seen[0]?.init ?? {}, 'Authorization')).toBeUndefined()
    expect(seen[0]?.init.credentials).toBe('omit')
    expect(seen[1]?.url).toBe('/wh-api/signup/admin/requests?state=pending,unfinished')
    expect(header(seen[1]?.init ?? {}, 'Authorization')).toBe(AUTH)
  })

  it('maps the server error body to SignupError with its code and status', async () => {
    const api = createHttpSignupApi({ adminAuthorization: () => AUTH, fetchImpl: fakeFetch(409, { code: 'lease_taken', message: 'busy' }, []) })
    const e = await api.admin.begin('r1', { username: 'Dana' }).catch((err: unknown) => err)
    expect(e).toBeInstanceOf(SignupError)
    expect(e).toMatchObject({ code: 'lease_taken', status: 409, message: 'busy', response: { status: 409 } })
  })

  it('reports an unknown error shape and a network failure', async () => {
    const api = createHttpSignupApi({ adminAuthorization: () => AUTH, fetchImpl: fakeFetch(500, 'oops', []) })
    expect(await api.info().catch((e: unknown) => e)).toMatchObject({ code: 'unknown', status: 500 })
    const down = createHttpSignupApi({ adminAuthorization: () => AUTH, fetchImpl: () => Promise.reject(new TypeError('Failed to fetch')) })
    expect(await down.info().catch((e: unknown) => e)).toMatchObject({ code: 'network', status: 0 })
  })

  it('refuses admin calls without a session and returns nothing for 204', async () => {
    const seen: Seen[] = []
    const signedOut = createHttpSignupApi({ adminAuthorization: () => null, fetchImpl: fakeFetch(200, {}, seen) })
    expect(await signedOut.admin.count().catch((e: unknown) => e)).toMatchObject({ code: 'unauthorized' })
    expect(seen).toHaveLength(0)
    const api = createHttpSignupApi({ adminAuthorization: () => AUTH, fetchImpl: fakeFetch(204, undefined, seen) })
    await expect(api.admin.remove('a/b')).resolves.toBeUndefined()
    expect(seen[0]?.url).toBe('/wh-api/signup/admin/requests/a%2Fb')
    expect(seen[0]?.init.method).toBe('DELETE')
  })
})
