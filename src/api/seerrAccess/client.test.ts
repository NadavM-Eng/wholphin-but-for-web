// Tests of the Seerr access HTTP client: paths, the Jellyfin authorization, error codes, and that no key or cookie travels.
import { describe, expect, it, vi } from 'vitest'
import { createHttpSeerrAccessApi } from './client'
import { isSeerrAccessError } from './errors'

const AUTH = 'MediaBrowser Client="t", Token="tok"'

function setup(answer: () => Response, auth: string | null = AUTH) {
  const fetchImpl = vi.fn<typeof fetch>(async () => answer())
  const api = createHttpSeerrAccessApi({ authorization: () => auth, fetchImpl })
  const call = (i = 0) => {
    const [url, init] = fetchImpl.mock.calls[i]!
    return { url: String(url), init: init!, headers: init!.headers as Record<string, string> }
  }
  return { api, fetchImpl, call }
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

describe('Seerr access client', () => {
  it('sends the Jellyfin authorization, no cookies, to our own routes', async () => {
    const { api, call } = setup(() => json({ state: 'none' }))
    await api.viewer.mine()
    const c = call()
    expect(c.url).toBe('/wh-api/seerr-access/mine')
    expect(c.headers.Authorization).toBe(AUTH)
    expect(c.init.credentials).toBe('omit')
    expect(c.init.method).toBe('GET')
  })

  it('maps every route to its path and method', async () => {
    const { api, call } = setup(() => json({}))
    await api.viewer.ask('please')
    await api.viewer.cancel()
    await api.admin.getConnection(true)
    await api.admin.getConnection()
    await api.admin.testKey('k1')
    await api.admin.saveKey('k2')
    await api.admin.removeKey()
    await api.admin.list(['waiting', 'declined'])
    await api.admin.approve('a/1')
    await api.admin.decline('a1', { reason: 'later' })
    await api.admin.grant('abc')
    const seen = Array.from({ length: 11 }, (_, i) => `${call(i).init.method} ${call(i).url} ${call(i).init.body ?? ''}`)
    expect(seen).toEqual([
      'POST /wh-api/seerr-access/ask {"note":"please"}',
      'DELETE /wh-api/seerr-access/mine ',
      'GET /wh-api/seerr-access/admin/connection?check=1 ',
      'GET /wh-api/seerr-access/admin/connection ',
      'POST /wh-api/seerr-access/admin/connection/test {"apiKey":"k1"}',
      'PUT /wh-api/seerr-access/admin/connection {"apiKey":"k2"}',
      'DELETE /wh-api/seerr-access/admin/connection ',
      'GET /wh-api/seerr-access/admin/asks?state=waiting,declined ',
      'POST /wh-api/seerr-access/admin/asks/a%2F1/approve {}',
      'POST /wh-api/seerr-access/admin/asks/a1/decline {"reason":"later"}',
      'POST /wh-api/seerr-access/admin/grant {"jellyfinUserId":"abc"}',
    ])
  })

  it('refuses to call while signed out', async () => {
    const { api, fetchImpl } = setup(() => json({}), null)
    await expect(api.viewer.mine()).rejects.toSatisfy((e) => isSeerrAccessError(e, 'unauthorized'))
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("turns the server's error into its code, with Retry-After", async () => {
    const { api } = setup(() => json({ code: 'rate_limited', message: 'slow down' }, 429, { 'Retry-After': '40' }))
    const e: unknown = await api.viewer.ask().catch((x: unknown) => x)
    expect(isSeerrAccessError(e, 'rate_limited')).toBe(true)
    expect(isSeerrAccessError(e) && e.retryAfterS).toBe(40)
  })

  it('reads a missing route (404, or the app page with 200) as not_found', async () => {
    const a = setup(() => new Response('<html></html>', { status: 200 }))
    await expect(a.api.admin.getConnection()).rejects.toSatisfy((e) => isSeerrAccessError(e, 'not_found'))
    const b = setup(() => new Response('nope', { status: 404 }))
    await expect(b.api.admin.count()).rejects.toSatisfy((e) => isSeerrAccessError(e, 'not_found'))
  })

  it('reports no answer as network', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new TypeError('offline')
    })
    const api = createHttpSeerrAccessApi({ authorization: () => AUTH, fetchImpl })
    await expect(api.viewer.mine()).rejects.toSatisfy((e) => isSeerrAccessError(e, 'network'))
  })
})
