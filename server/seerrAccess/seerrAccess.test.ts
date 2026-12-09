// End-to-end tests of Request content without a Seerr sign-in, against a Seerr stand-in and a Jellyfin stand-in (never the real servers or key): who acts as whom, the allowlist, our own ownership checks, asks and approvals.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../app.ts'
import { loadConfig } from '../config.ts'
import { createSeerrStandIn, type StandInOptions } from './seerrStandIn.ts'

// a made-up key for the stand-in only
const KEY = 'standInKey0000000000000000000000'
const SEERR = 'http://seerr-standin:5055'
const JF = 'http://jellyfin-standin:8096'
const HOST = 'app.example'

const hex = (pair: string) => pair.repeat(16)
type JfUser = { token: string; Id: string; Name: string; HasPassword: boolean; admin?: boolean; disabled?: boolean }
const P = {
  owner: { token: 'o'.repeat(32), Id: hex('b2'), Name: 'Owner', HasPassword: true, admin: true },
  noa: { token: 'n'.repeat(32), Id: hex('a1'), Name: 'Noa', HasPassword: true },
  tom: { token: 't'.repeat(32), Id: hex('f6'), Name: 'Tom', HasPassword: true },
  dana: { token: 'd'.repeat(32), Id: hex('d4'), Name: 'Dana', HasPassword: true },
  guest: { token: 'g'.repeat(32), Id: hex('c3'), Name: 'Guest', HasPassword: false },
  dup: { token: 'u'.repeat(32), Id: hex('e5'), Name: 'Dup', HasPassword: true },
  adv: { token: 'v'.repeat(32), Id: hex('07'), Name: 'Adv', HasPassword: true },
  off: { token: 'x'.repeat(32), Id: hex('99'), Name: 'Off', HasPassword: true, disabled: true },
} satisfies Record<string, JfUser>
const JF_USERS: JfUser[] = Object.values(P)

const ADMIN = 2
const REQUEST = 32
const REQUEST_ADVANCED = 8192
const AUTO_APPROVE = 128
const REQUEST_VIEW = 16384

function standInUsers(): StandInOptions['users'] {
  return [
    { id: 1, jellyfinUserId: P.owner.Id, displayName: 'Owner', email: 'owner@example.test', permissions: ADMIN },
    { id: 2, jellyfinUserId: P.noa.Id, displayName: 'Noa', email: 'noa@example.test', permissions: REQUEST },
    { id: 3, jellyfinUserId: P.tom.Id, displayName: 'Tom', email: 'tom@example.test', permissions: 0 },
    { id: 4, jellyfinUserId: P.dup.Id, displayName: 'Dup', email: 'dup1@example.test', permissions: REQUEST },
    { id: 5, jellyfinUserId: P.dup.Id.toUpperCase(), displayName: 'Dup2', email: 'dup2@example.test', permissions: REQUEST },
    { id: 6, jellyfinUserId: P.adv.Id, displayName: 'Adv', email: 'adv@example.test', permissions: REQUEST | REQUEST_ADVANCED },
  ]
}

function setup(o: { envKey?: boolean; defaultPermissions?: number } = {}) {
  const seerr = createSeerrStandIn({
    apiKey: KEY,
    users: standInUsers(),
    jellyfinUsers: JF_USERS.map((u) => ({ Id: u.Id, Name: u.Name })),
    requests: [
      { id: 10, type: 'movie', status: 1, requestedById: 1, tmdbId: 603 },
      { id: 11, type: 'movie', status: 1, requestedById: 2, tmdbId: 603 },
      { id: 13, type: 'tv', status: 2, requestedById: 6, tmdbId: 1399 },
    ],
    defaultPermissions: o.defaultPermissions,
  })
  const jfCalls: string[] = []
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    if (url.origin === SEERR) return seerr.app.fetch(new Request(url, init))
    if (url.origin === JF) {
      jfCalls.push(url.pathname)
      const token = /Token="([^"]+)"/.exec(new Headers(init?.headers).get('authorization') ?? '')?.[1]
      const me = JF_USERS.find((u) => u.token === token)
      if (!me) return new Response('', { status: 401 })
      const dto = (u: JfUser) => ({ Id: u.Id, Name: u.Name, HasPassword: u.HasPassword, Policy: { IsAdministrator: u.admin === true, IsDisabled: u.disabled === true } })
      if (url.pathname === '/Users/Me') return Response.json(dto(me))
      const m = /^\/Users\/([0-9a-f]{32})$/.exec(url.pathname)
      if (m) {
        if (!me.admin) return new Response('', { status: 403 })
        const u = JF_USERS.find((x) => x.Id === m[1])
        return u ? Response.json(dto(u)) : new Response('', { status: 404 })
      }
    }
    return new Response('', { status: 599 })
  }) as typeof fetch
  vi.stubGlobal('fetch', fakeFetch)

  const dist = mkdtempSync(join(tmpdir(), 'ww-seerr-dist-'))
  writeFileSync(join(dist, 'index.html'), '<!doctype html>')
  const dataDir = mkdtempSync(join(tmpdir(), 'ww-seerr-data-'))
  const env: Record<string, string> = {
    DIST_DIR: dist,
    DATA_DIR: dataDir,
    JELLYFIN_URL: JF,
    SEERR_URL: SEERR,
    SEERR_SERVER_MODE: '1',
    TRUST_PROXY: 'true',
    SIGNUP_SECRET: Buffer.alloc(32, 7).toString('base64'),
  }
  if (o.envKey !== false) env.SEERR_API_KEY = KEY
  const app = createApp(loadConfig(env))

  let ip = 0
  async function call(who: JfUser | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { host: HOST, 'x-forwarded-for': `10.0.0.${(ip++ % 200) + 1}`, ...headers }
    if (who) h.authorization = `MediaBrowser Client="Wholphin Web", Token="${who.token}"`
    if (body !== undefined) h['content-type'] = 'application/json'
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) })
    const text = await res.text()
    let json: unknown = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = text
    }
    return { status: res.status, headers: res.headers, json: json as Record<string, unknown> & unknown[], text }
  }
  const seerrCalls = (path: string) => seerr.state.calls.filter((c) => c.path === `/api/v1${path}`)
  return { app, seerr, call, seerrCalls, dataDir, jfCalls }
}

let s: ReturnType<typeof setup>
beforeEach(() => {
  s = setup()
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('acting for a viewer', () => {
  it('asks Seerr as the viewer’s own account, never without X-Api-User, and ignores keys the browser sends', async () => {
    const r = await s.call(P.noa, 'GET', '/wh-api/seerr/auth/me', undefined, { 'x-api-key': 'nope', 'x-api-user': '1', cookie: 'connect.sid=abc' })
    expect(r.status).toBe(200)
    expect(r.json.id).toBe(2)
    for (const c of s.seerr.state.calls) {
      expect(c.apiKey).toBe(KEY)
      expect(c.apiUser).toMatch(/^[1-9]\d*$/)
      expect(c.headers.cookie).toBeUndefined()
    }
    expect(s.seerrCalls('/auth/me').at(-1)?.apiUser).toBe('2')
    expect(r.headers.get('cache-control')).toBe('private, no-store')
    expect(r.headers.get('vary')).toContain('Authorization')
  })

  it('builds the headers Seerr gets from scratch', async () => {
    await s.call(P.noa, 'GET', '/wh-api/seerr/search?query=matrix', undefined, { 'accept-language': 'he-IL,he;q=0.9', 'x-forwarded-host': 'evil.example', 'x-custom': '1' })
    const c = s.seerrCalls('/search').at(-1)!
    expect(Object.keys(c.headers).sort()).toEqual(['accept', 'accept-language', 'x-api-key', 'x-api-user'])
  })

  it('cuts other people’s user records to a name and a picture, and keeps the viewer’s own', async () => {
    const r = await s.call(P.noa, 'GET', '/wh-api/seerr/movie/603')
    expect(r.status).toBe(200)
    expect(r.text).not.toContain('owner@example.test')
    expect(r.text).toContain('noa@example.test')
    const reqs = (r.json.mediaInfo as { requests: Array<{ requestedBy: Record<string, unknown> }> }).requests
    expect(reqs[0].requestedBy).toEqual({ id: 1, displayName: 'Owner', avatar: expect.any(String) as string })
  })

  it('refuses a person with no Seerr account, a guest without a password, a disabled account and a person linked twice', async () => {
    expect((await s.call(P.dana, 'GET', '/wh-api/seerr/auth/me')).json.code).toBe('no_seerr_account')
    const g = await s.call(P.guest, 'GET', '/wh-api/seerr/auth/me')
    expect([g.status, g.json.code]).toEqual([403, 'no_password'])
    expect((await s.call(P.off, 'GET', '/wh-api/seerr/auth/me')).status).toBe(403)
    expect((await s.call(P.dup, 'GET', '/wh-api/seerr/auth/me')).json.code).toBe('account_conflict')
    expect((await s.call(null, 'GET', '/wh-api/seerr/auth/me')).status).toBe(401)
  })

  it('refuses anything off the allowlist before Seerr is asked', async () => {
    const before = s.seerr.state.calls.length
    for (const [m, p] of [
      ['GET', '/wh-api/seerr/settings/main'],
      ['GET', '/wh-api/seerr/user'],
      ['POST', '/wh-api/seerr/user/import-from-jellyfin'],
      ['POST', '/wh-api/seerr/auth/local'],
      ['GET', '/wh-api/seerr/user/2/settings/main'],
      ['POST', '/wh-api/seerr/user/3/settings/permissions'],
      ['GET', '/wh-api/seerr/movie/603/../../settings/main'],
      ['GET', '/wh-api/seerr/movie/0x5'],
      ['POST', '/wh-api/seerr/request/10/approve'],
    ] as const) {
      const r = await s.call(P.noa, m, p, m === 'POST' ? {} : undefined)
      expect(r.status, `${m} ${p}`).toBe(404)
    }
    expect(s.seerr.state.calls.length).toBe(before)
  })

  it('checks each route’s query: unknown keys left out, bad or oversized values refused', async () => {
    await s.call(P.noa, 'GET', '/wh-api/seerr/search?query=dune&page=2&evil=1')
    expect(s.seerrCalls('/search').at(-1)?.query).toBe('?query=dune&page=2')
    expect((await s.call(P.noa, 'GET', '/wh-api/seerr/request?take=500')).status).toBe(400)
    expect((await s.call(P.noa, 'GET', `/wh-api/seerr/search?query=${'a'.repeat(201)}`)).status).toBe(400)
    expect((await s.call(P.noa, 'GET', '/wh-api/seerr/search?page=1')).status).toBe(400)
  })

  it('lets a viewer see only their own quota, and Radarr details only with advanced requests', async () => {
    expect((await s.call(P.noa, 'GET', '/wh-api/seerr/user/2/quota')).status).toBe(200)
    expect((await s.call(P.noa, 'GET', '/wh-api/seerr/user/1/quota')).status).toBe(403)
    expect((await s.call(P.noa, 'GET', '/wh-api/seerr/service/radarr')).status).toBe(403)
    expect((await s.call(P.adv, 'GET', '/wh-api/seerr/service/radarr')).status).toBe(200)
  })

  it('rebuilds a new request: never another user, folders only for advanced requests', async () => {
    const body = { mediaType: 'movie', mediaId: 78, userId: 1, rootFolder: '/mnt/elsewhere', serverId: 0, tags: [1], is4k: false }
    expect((await s.call(P.noa, 'POST', '/wh-api/seerr/request', body)).status).toBe(201)
    expect(s.seerrCalls('/request').at(-1)?.body).toEqual({ mediaType: 'movie', mediaId: 78, is4k: false })
    await s.call(P.adv, 'POST', '/wh-api/seerr/request', body)
    expect(s.seerrCalls('/request').at(-1)?.body).toEqual({ mediaType: 'movie', mediaId: 78, is4k: false, rootFolder: '/mnt/elsewhere', serverId: 0, tags: [1] })
    expect((await s.call(P.noa, 'POST', '/wh-api/seerr/request', { mediaType: 'book', mediaId: 1 })).status).toBe(400)
  })

  it('lets a viewer delete or edit only their own request (Seerr itself lets anyone delete a waiting one)', async () => {
    expect((await s.call(P.noa, 'DELETE', '/wh-api/seerr/request/10')).status).toBe(403)
    // allowed to see everyone's requests is not allowed to delete them: our own check, not Seerr's
    s.seerr.state.users.find((u) => u.id === 2)!.permissions = REQUEST | REQUEST_VIEW
    const del = await s.call(P.noa, 'DELETE', '/wh-api/seerr/request/10')
    expect([del.status, del.json.code]).toEqual([403, 'not_own'])
    expect(s.seerr.state.calls.some((c) => c.method === 'DELETE')).toBe(false)
    expect((await s.call(P.noa, 'DELETE', '/wh-api/seerr/request/11')).status).toBe(204)
    // the edit's kind comes from the stored request: "tv" on a film is not believed
    s.seerr.state.requests.push({ id: 20, type: 'movie', status: 1, requestedById: 2, tmdbId: 5 })
    await s.call(P.noa, 'PUT', '/wh-api/seerr/request/20', { mediaType: 'tv', rootFolder: '/x', seasons: [1] })
    const put = s.seerr.state.calls.filter((c) => c.method === 'PUT').at(-1)
    expect(put?.body).toEqual({ mediaType: 'movie', seasons: [1] })
    // no longer waiting: the owner of it may not edit
    expect((await s.call(P.adv, 'PUT', '/wh-api/seerr/request/13', { seasons: [1] })).json.code).toBe('not_own')
  })

  it('refuses writes from other sites and without JSON', async () => {
    expect((await s.call(P.noa, 'POST', '/wh-api/seerr/request', { mediaType: 'movie', mediaId: 1 }, { origin: 'https://evil.example' })).status).toBe(403)
    const r = await s.app.request('/wh-api/seerr/request', {
      method: 'POST',
      headers: { host: HOST, 'x-forwarded-for': '10.1.1.1', authorization: `MediaBrowser Token="${P.noa.token}"`, 'content-type': 'text/plain' },
      body: '{"mediaType":"movie","mediaId":1}',
    })
    expect(r.status).toBe(400)
  })
})

describe('security review 9, low items', () => {
  it('never passes on Seerr’s own words about a failure of its own', async () => {
    s.seerr.state.failPath = '/api/v1/movie/603'
    const r = await s.call(P.noa, 'GET', '/wh-api/seerr/movie/603')
    expect([r.status, r.json.code]).toEqual([502, 'seerr_unavailable'])
    expect(r.text).not.toContain('SQLITE')
  })

  it('stops an address after 20 tokens Jellyfin does not know', async () => {
    const stranger = { ...P.noa, token: 'z'.repeat(32) }
    const headers = { 'x-forwarded-for': '10.9.9.9' }
    for (let i = 0; i < 20; i++) expect((await s.call(stranger, 'GET', '/wh-api/seerr/auth/me', undefined, headers)).status).toBe(401)
    expect((await s.call(stranger, 'GET', '/wh-api/seerr/auth/me', undefined, headers)).status).toBe(429)
    expect((await s.call(stranger, 'GET', '/wh-api/seerr-access/mine', undefined, headers)).status).toBe(401)
  })

  it('cuts a body over 64 KB', async () => {
    const big = { mediaType: 'movie', mediaId: 1, pad: 'x'.repeat(70 * 1024) }
    expect((await s.call(P.noa, 'POST', '/wh-api/seerr/request', big)).status).toBe(413)
    expect(s.seerrCalls('/request').filter((c) => c.method === 'POST')).toEqual([])
  })
})

describe('the connection check', () => {
  it('turns acting off when Seerr does not honour X-Api-User, or its Jellyfin sign-in is off', async () => {
    s.seerr.state.ignoreApiUser = true
    const conn = await s.call(P.owner, 'GET', '/wh-api/seerr-access/admin/connection?check=1')
    expect(conn.json.state).toBe('unsafe')
    expect((await s.call(P.noa, 'GET', '/wh-api/seerr/search?query=x')).json.code).toBe('seerr_unavailable')
    s.seerr.state.ignoreApiUser = false
    s.seerr.state.mediaServerLogin = false
    expect((await s.call(P.owner, 'GET', '/wh-api/seerr-access/admin/connection?check=1')).json.state).toBe('jellyfin_login_off')
  })

  it('reports CSRF protection, keeps reads and stops writes', async () => {
    s.seerr.state.csrfProtection = true
    const conn = await s.call(P.owner, 'GET', '/wh-api/seerr-access/admin/connection?check=1')
    expect(conn.json).toMatchObject({ state: 'csrf_on', configured: true, source: 'env', seerrVersion: '3.1.0', keyUser: 'Owner', address: SEERR, seerrUsers: 6, duplicateLinks: 1 })
    expect((await s.call(P.noa, 'GET', '/wh-api/seerr/movie/603')).status).toBe(200)
    expect((await s.call(P.noa, 'POST', '/wh-api/seerr/request', { mediaType: 'movie', mediaId: 1 })).json.code).toBe('csrf_on')
  })

  it('never returns the key, and refuses a key set in the server settings to be replaced', async () => {
    const conn = await s.call(P.owner, 'GET', '/wh-api/seerr-access/admin/connection')
    expect(conn.text).not.toContain(KEY)
    expect(conn.text).not.toContain(KEY.slice(-4))
    expect((await s.call(P.owner, 'PUT', '/wh-api/seerr-access/admin/connection', { apiKey: 'anotherKey00000000000000' })).json.code).toBe('env_key')
  })

  it('keeps a key set in the panel sealed on disk, after testing it', async () => {
    s = setup({ envKey: false })
    expect((await s.call(P.noa, 'GET', '/wh-api/seerr/auth/me')).json.code).toBe('not_configured')
    expect((await s.call(P.owner, 'POST', '/wh-api/seerr-access/admin/connection/test', { apiKey: 'wrongKey0000000000000000' })).json).toMatchObject({ ok: false, state: 'bad_key' })
    expect((await s.call(P.owner, 'PUT', '/wh-api/seerr-access/admin/connection', { apiKey: 'wrongKey0000000000000000' })).json.code).toBe('bad_key')
    const saved = await s.call(P.owner, 'PUT', '/wh-api/seerr-access/admin/connection', { apiKey: KEY })
    expect(saved.json).toMatchObject({ state: 'ok', source: 'admin' })
    expect(readFileSync(join(s.dataDir, 'seerr.json'), 'utf8')).not.toContain(KEY)
    expect((await s.call(P.noa, 'GET', '/wh-api/seerr/auth/me')).json.id).toBe(2)
    expect((await s.call(P.owner, 'DELETE', '/wh-api/seerr-access/admin/connection')).json.state).toBe('not_configured')
  })

  it('lets only real administrators in (IsAdministrator true), not the viewer check', async () => {
    expect((await s.call(P.noa, 'GET', '/wh-api/seerr-access/admin/connection')).status).toBe(403)
    expect((await s.call(P.noa, 'GET', '/wh-api/seerr-access/admin/asks')).status).toBe(403)
  })
})

describe('asking for access', () => {
  it('records a person without a Seerr account, and approving imports exactly their Jellyfin id', async () => {
    const asked = await s.call(P.dana, 'POST', '/wh-api/seerr-access/ask', { note: 'For the kids ‮evil‬\u0007' })
    expect(asked.json).toMatchObject({ state: 'waiting', reason: 'no_account' })
    const [row] = (await s.call(P.owner, 'GET', '/wh-api/seerr-access/admin/asks?state=waiting')).json as unknown as Array<{ id: string; note: string; name: string }>
    expect(row).toMatchObject({ name: 'Dana', note: 'For the kids evil' })
    expect((await s.call(P.owner, 'GET', '/wh-api/seerr-access/admin/count')).json).toEqual({ waiting: 1 })
    const ok = await s.call(P.owner, 'POST', `/wh-api/seerr-access/admin/asks/${row.id}/approve`, {})
    expect(ok.json).toMatchObject({ state: 'approved', granted: { imported: true, autoApprove: 'none' } })
    const imp = s.seerrCalls('/user/import-from-jellyfin')
    expect(imp.map((c) => [c.body, c.apiUser])).toEqual([[{ jellyfinUserIds: [P.dana.Id] }, '1']])
    expect((await s.call(P.dana, 'GET', '/wh-api/seerr-access/mine')).json.state).toBe('approved')
    expect((await s.call(P.dana, 'GET', '/wh-api/seerr/auth/me')).status).toBe(200)
  })

  it('adds only request permission, to the set read just then, when the account has none; and says when requests approve themselves', async () => {
    s.seerr.state.users.find((u) => u.id === 3)!.permissions = AUTO_APPROVE
    await s.call(P.tom, 'POST', '/wh-api/seerr-access/ask', {})
    const [row] = (await s.call(P.owner, 'GET', '/wh-api/seerr-access/admin/asks')).json as unknown as Array<{ id: string; reason: string }>
    expect(row.reason).toBe('no_permission')
    const ok = await s.call(P.owner, 'POST', `/wh-api/seerr-access/admin/asks/${row.id}/approve`, {})
    expect(ok.json.granted).toEqual({ seerrUserId: 3, imported: false, autoApprove: 'all' })
    const w = s.seerr.state.calls.filter((c) => c.method === 'POST' && c.path === '/api/v1/user/3/settings/permissions')
    expect(w.map((c) => c.body)).toEqual([{ permissions: AUTO_APPROVE | REQUEST }])
  })

  it('stores nothing for someone who can request already', async () => {
    expect((await s.call(P.noa, 'POST', '/wh-api/seerr-access/ask', {})).json.state).toBe('approved')
    expect((await s.call(P.owner, 'GET', '/wh-api/seerr-access/admin/count')).json).toEqual({ waiting: 0 })
  })

  it('shows a decline with the owner’s reason and the day to ask again, and lets a waiting ask be withdrawn', async () => {
    await s.call(P.dana, 'POST', '/wh-api/seerr-access/ask', {})
    const [row] = (await s.call(P.owner, 'GET', '/wh-api/seerr-access/admin/asks')).json as unknown as Array<{ id: string }>
    await s.call(P.owner, 'POST', `/wh-api/seerr-access/admin/asks/${row.id}/decline`, { reason: 'Let’s talk on Saturday' })
    const mine = (await s.call(P.dana, 'GET', '/wh-api/seerr-access/mine')).json
    expect(mine).toMatchObject({ state: 'declined', ownerNote: 'Let’s talk on Saturday' })
    expect(typeof mine.canAskAgainAt).toBe('string')
    expect((await s.call(P.dana, 'POST', '/wh-api/seerr-access/ask', {})).json.code).toBe('too_soon')
    expect((await s.call(P.owner, 'DELETE', `/wh-api/seerr-access/admin/asks/${row.id}`)).status).toBe(204)
    await s.call(P.dana, 'POST', '/wh-api/seerr-access/ask', {})
    expect((await s.call(P.dana, 'DELETE', '/wh-api/seerr-access/mine')).json.state).toBe('none')
  })

  it('never lets a guest ask, and never imports a guest, a disabled account or someone Jellyfin does not know', async () => {
    expect((await s.call(P.guest, 'POST', '/wh-api/seerr-access/ask', {})).json.code).toBe('not_eligible')
    expect((await s.call(P.owner, 'POST', '/wh-api/seerr-access/admin/grant', { jellyfinUserId: P.guest.Id })).json.code).toBe('not_eligible')
    expect((await s.call(P.owner, 'POST', '/wh-api/seerr-access/admin/grant', { jellyfinUserId: P.off.Id })).json.code).toBe('not_eligible')
    expect((await s.call(P.owner, 'POST', '/wh-api/seerr-access/admin/grant', { jellyfinUserId: hex('ee') })).json.code).toBe('user_gone')
    expect(s.seerrCalls('/user/import-from-jellyfin')).toEqual([])
  })

  it('grants for the sign-up "Requests" tick, with Seerr’s own default permissions', async () => {
    s = setup({ defaultPermissions: REQUEST | AUTO_APPROVE })
    const g = await s.call(P.owner, 'POST', '/wh-api/seerr-access/admin/grant', { jellyfinUserId: P.dana.Id })
    expect(g.json).toMatchObject({ imported: true, autoApprove: 'all' })
    // every grant is on the list, with who gave it
    const rows = (await s.call(P.owner, 'GET', '/wh-api/seerr-access/admin/asks?state=approved')).json as unknown as Array<Record<string, unknown>>
    expect(rows).toEqual([expect.objectContaining({ jellyfinUserId: P.dana.Id, name: 'Dana', reason: 'granted', state: 'approved', granted: expect.objectContaining({ imported: true }) as unknown })])
    expect(s.seerr.state.calls.filter((c) => c.method === 'POST' && c.path.endsWith('/settings/permissions'))).toEqual([])
  })
})
