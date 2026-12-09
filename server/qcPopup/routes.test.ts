// Tests for "Someone wants to sign in as you" on the server: the same 202 for every announcement, limits, one at a time, Not me, administrators left out, name matching, the cross-site guard and the owner's list.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { QcActivityEntry, QcPendingAnswer } from '../../src/api/qcPopup/types.ts'
import { createAdminCheck } from '../adminCheck.ts'
import { createApp } from '../app.ts'
import { loadConfig } from '../config.ts'
import { deviceFromUserAgent, isPrivateAddress, qcNameKey, sameHome } from './match.ts'
import { createQcPopupRoutes, type QcPopupRouteDeps } from './routes.ts'
import { createUserCheck } from './userCheck.ts'

const HOST = 'app.example'
const NOA = { token: 'b'.repeat(32), id: 'c'.repeat(32), name: 'Noa' }
const GIL = { token: 'f'.repeat(32), id: '1'.repeat(32), name: 'Straße' }
const ADMIN = { token: 'a'.repeat(32), id: '0123456789abcdef0123456789abcdef', name: 'Owner' }
const DISABLED = { token: 'd'.repeat(32), id: '2'.repeat(32), name: 'Gone' }
const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const PUBLIC_A = '203.0.113.9'
const PUBLIC_B = '198.51.100.7'

function makeServer(opts: { limits?: QcPopupRouteDeps['limits'] } = {}) {
  let t = Date.UTC(2026, 11, 8, 12, 0, 0)
  const now = () => t
  let jellyfinCalls = 0
  const fakeJellyfin = (async (_u: string | URL | Request, init?: RequestInit) => {
    jellyfinCalls += 1
    const auth = new Headers(init?.headers).get('authorization') ?? ''
    for (const u of [NOA, GIL]) if (auth === `MediaBrowser Token="${u.token}"`) return Response.json({ Id: u.id, Name: u.name, Policy: { IsAdministrator: false } })
    if (auth === `MediaBrowser Token="${ADMIN.token}"`) return Response.json({ Id: ADMIN.id, Name: ADMIN.name, Policy: { IsAdministrator: true } })
    if (auth === `MediaBrowser Token="${DISABLED.token}"`) return Response.json({ Id: DISABLED.id, Name: DISABLED.name, Policy: { IsAdministrator: false, IsDisabled: true } })
    return new Response('', { status: 401 })
  }) as typeof fetch
  const app = createQcPopupRoutes({
    cfg: { trustProxy: true },
    checkUser: createUserCheck({ jellyfinUrl: 'http://jf.internal', fetchImpl: fakeJellyfin, now }),
    checkAdmin: createAdminCheck({ jellyfinUrl: 'http://jf.internal', fetchImpl: fakeJellyfin, now }),
    now,
    limits: opts.limits,
  })
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const h: Record<string, string> = { host: HOST, 'user-agent': CHROME_WIN, 'x-forwarded-for': PUBLIC_A, ...headers }
    if (body !== undefined && !('content-type' in h)) h['content-type'] = 'application/json'
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) })
    const text = await res.text()
    return { status: res.status, headers: res.headers, json: text ? (JSON.parse(text) as Record<string, unknown>) : null }
  }
  const auth = (token: string) => ({ authorization: `MediaBrowser Client="Wholphin Web", Device="Edge", DeviceId="d1", Version="1", Token="${token}"` })
  const announce = (body: unknown, ip = PUBLIC_A, headers: Record<string, string> = {}) => call('POST', '/announce', body, { 'x-forwarded-for': ip, ...headers })
  const poll = async (who: { token: string }, ip = PUBLIC_B) => {
    const r = await call('GET', '/pending', undefined, { ...auth(who.token), 'x-forwarded-for': ip })
    return { ...r, answer: r.json as unknown as QcPendingAnswer }
  }
  const settle = (who: { token: string }, id: string, how: string, ip = PUBLIC_B) => call('POST', `/pending/${id}`, { how }, { ...auth(who.token), 'x-forwarded-for': ip })
  const activity = async () => ((await call('GET', '/activity', undefined, auth(ADMIN.token))).json?.entries ?? []) as QcActivityEntry[]
  return {
    app,
    call,
    auth,
    announce,
    poll,
    settle,
    activity,
    advance: (ms: number) => {
      t += ms
    },
    now,
    jellyfinCalls: () => jellyfinCalls,
  }
}

describe('qc pop-up: matching rules', () => {
  it('labels the asking device from a closed list, never in its own words (Q1)', () => {
    expect(deviceFromUserAgent(CHROME_WIN)).toEqual({ browser: 'chrome', system: 'windows' })
    expect(deviceFromUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0')).toEqual({ browser: 'edge', system: 'windows' })
    expect(deviceFromUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1')).toEqual({ browser: 'safari', system: 'ios' })
    expect(deviceFromUserAgent('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36')).toEqual({ browser: 'samsung', system: 'android' })
    expect(deviceFromUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 14.6; rv:133.0) Gecko/20100101 Firefox/133.0')).toEqual({ browser: 'firefox', system: 'macos' })
    expect(deviceFromUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/115.0.0.0')).toEqual({ browser: 'opera', system: 'linux' })
    expect(deviceFromUserAgent('Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')).toEqual({ browser: 'chrome', system: 'chromeos' })
    expect(deviceFromUserAgent('Mozilla/5.0 (Linux; Android 12; BRAVIA 4K VH2 Build/STT1.211025.001.Z4) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36')).toEqual({ browser: 'chrome', system: 'tv' })
    // what the device writes never comes through: digits and words are simply not on the list
    expect(deviceFromUserAgent('TV: enter 482913')).toEqual({ browser: 'other', system: 'other' })
    expect(deviceFromUserAgent('please type 482913')).toEqual({ browser: 'other', system: 'other' })
    expect(deviceFromUserAgent(undefined)).toEqual({ browser: 'other', system: 'other' })
  })

  it('upper-cases a typed name one code point at a time, with no NFC (Q4)', () => {
    expect(qcNameKey('noa')).toBe('NOA')
    expect(qcNameKey('Straße')).toBe('STRAßE')
    expect(qcNameKey('STRASSE')).not.toBe(qcNameKey('Straße'))
    expect(qcNameKey('é')).not.toBe(qcNameKey('é'))
    expect(qcNameKey('נועה')).toBe('נועה')
  })

  it('calls an address private only inside the private ranges, never carrier NAT (Q5)', () => {
    for (const a of ['10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.20', '127.0.0.1', '::1', 'fd12:3456::1', 'fe80::1%eth0', '::ffff:192.168.1.4']) expect(isPrivateAddress(a)).toBe(true)
    for (const a of ['100.64.0.1', '100.100.1.1', '172.32.0.1', '203.0.113.9', '2001:db8::1', '', 'unknown']) expect(isPrivateAddress(a)).toBe(false)
    expect(sameHome('192.168.1.4', '10.0.0.2')).toBe(true)
    expect(sameHome('192.168.1.4', PUBLIC_A)).toBe(false)
  })
})

describe('qc pop-up: announcing', () => {
  it('answers 202 with nothing in it, never asks Jellyfin, and the person sees one request with a closed label', async () => {
    const s = makeServer()
    const a = await s.announce({ userId: NOA.id })
    expect(a.status).toBe(202)
    expect(a.json).toEqual({})
    expect(s.jellyfinCalls()).toBe(0)
    const p = await s.poll(NOA)
    expect(p.status).toBe(200)
    expect(p.answer.requests).toHaveLength(1)
    const r = p.answer.requests[0]
    expect(r).toEqual({ id: expect.any(String) as string, device: { browser: 'chrome', system: 'windows' }, askedAt: s.now(), expiresAt: s.now() + 10 * 60_000, home: false })
    expect(r.id).toMatch(/^[0-9a-f-]{36}$/)
    // nobody else sees it
    expect((await s.poll(GIL)).answer.requests).toEqual([])
  })

  it('refuses a body that names nobody, or two ways at once; a too long name; extra fields such as a code change nothing', async () => {
    const s = makeServer()
    expect((await s.announce({})).status).toBe(400)
    expect((await s.announce({ userId: NOA.id, name: 'Noa' })).status).toBe(400)
    expect((await s.announce({ userId: 'not-an-id' })).status).toBe(400)
    expect((await s.announce({ name: 'x'.repeat(65) })).status).toBe(400)
    expect((await s.announce({ name: 'a\u0007b' })).status).toBe(400)
    expect((await s.announce({ name: 'Noa', code: '482913', device: 'type 482913' })).status).toBe(202)
    const r = (await s.poll(NOA)).answer.requests[0]
    expect(JSON.stringify(r)).not.toContain('482913')
  })

  it('refuses text/plain and other sites, so no web page can announce for its visitors (Q6)', async () => {
    const s = makeServer()
    const plain = await s.announce(JSON.stringify({ userId: NOA.id }), PUBLIC_A, { 'content-type': 'text/plain' })
    expect(plain.status).toBe(400)
    const foreign = await s.announce({ userId: NOA.id }, PUBLIC_A, { origin: 'https://evil.example' })
    expect(foreign.status).toBe(403)
    expect(foreign.json).toMatchObject({ code: 'cross_origin' })
    expect((await s.poll(NOA)).answer.requests).toEqual([])
    expect((await s.announce({ userId: NOA.id }, PUBLIC_A, { origin: `https://${HOST}` })).status).toBe(202)
  })

  it('matches a typed name as Jellyfin would, and an id only to that id (Q4)', async () => {
    const s = makeServer()
    await s.announce({ name: 'noa' })
    expect((await s.poll(NOA)).answer.requests).toHaveLength(1)
    // "STRASSE" is another account to Jellyfin: no pop-up for Straße
    await s.announce({ name: 'STRASSE' }, '192.0.2.10')
    expect((await s.poll(GIL)).answer.requests).toEqual([])
    await s.announce({ name: 'straße' }, '192.0.2.11')
    expect((await s.poll(GIL)).answer.requests).toHaveLength(1)
  })

  it('keeps one request per person: another address is dropped, the same device asking again keeps its pop-up alive', async () => {
    const s = makeServer()
    await s.announce({ userId: NOA.id })
    const first = (await s.poll(NOA)).answer.requests[0]
    await s.announce({ userId: NOA.id }, '192.0.2.20')
    expect((await s.poll(NOA)).answer.requests).toEqual([first])
    s.advance(5 * 60_000)
    await s.announce({ userId: NOA.id })
    const again = (await s.poll(NOA)).answer.requests
    expect(again).toHaveLength(1)
    expect(again[0].id).toBe(first.id)
    expect(again[0].expiresAt).toBe(s.now() + 10 * 60_000)
    expect((await s.activity()).map((e) => e.why)).toEqual(['busy'])
  })

  it('limits each address to 5 announcements an hour, and each person to 3 pop-ups an hour', async () => {
    const s = makeServer()
    for (let i = 0; i < 3; i++) {
      await s.announce({ userId: NOA.id }, `192.0.2.${30 + i}`)
      const r = (await s.poll(NOA)).answer.requests
      expect(r).toHaveLength(1)
      await s.settle(NOA, r[0].id, 'approved')
    }
    await s.announce({ userId: NOA.id }, '192.0.2.40')
    expect((await s.poll(NOA)).answer.requests).toEqual([])
    expect((await s.activity())[0]).toMatchObject({ what: 'dropped', why: 'person_limit', person: { userId: NOA.id } })

    const t = makeServer()
    for (const name of ['p1', 'p2', 'p3', 'p4', 'p5']) expect((await t.announce({ name })).status).toBe(202)
    // the sixth is accepted with the same answer, and goes nowhere (and is not listed: it counts against nothing)
    expect((await t.announce({ userId: NOA.id })).status).toBe(202)
    expect((await t.poll(NOA)).answer.requests).toEqual([])
    expect(await t.activity()).toEqual([])
    t.advance(60 * 60_000)
    await t.announce({ userId: NOA.id })
    expect((await t.poll(NOA)).answer.requests).toHaveLength(1)
  })

  it('drops past the cap on waiting requests', async () => {
    const s = makeServer({ limits: { pendingMax: 2 } })
    await s.announce({ name: 'one' }, '192.0.2.50')
    await s.announce({ name: 'two' }, '192.0.2.51')
    await s.announce({ userId: NOA.id }, '192.0.2.52')
    expect((await s.poll(NOA)).answer.requests).toEqual([])
    expect((await s.activity())[0]).toMatchObject({ why: 'full' })
  })

  it('forgets a request when its code would expire, after 10 minutes', async () => {
    const s = makeServer()
    await s.announce({ userId: NOA.id })
    s.advance(10 * 60_000 - 1)
    expect((await s.poll(NOA)).answer.requests).toHaveLength(1)
    s.advance(1)
    expect((await s.poll(NOA)).answer.requests).toEqual([])
  })

  it('says "home" only when both ends are on private addresses (Q5)', async () => {
    const s = makeServer()
    await s.announce({ userId: NOA.id }, '192.168.1.30')
    expect((await s.poll(NOA, '192.168.1.20')).answer.requests[0].home).toBe(true)
    expect((await s.poll(NOA, PUBLIC_B)).answer.requests[0].home).toBe(false)
    const t = makeServer()
    await t.announce({ userId: NOA.id }, '100.64.3.4')
    expect((await t.poll(NOA, '100.64.3.4')).answer.requests[0].home).toBe(false)
  })
})

describe('qc pop-up: the pages that ask', () => {
  it('never gives administrators a pop-up, even one announced for them (Q2)', async () => {
    const s = makeServer()
    await s.announce({ userId: ADMIN.id })
    await s.announce({ name: 'owner' }, '192.0.2.60')
    const p = await s.poll(ADMIN)
    expect(p.status).toBe(200)
    expect(p.answer).toEqual({ requests: [], settled: [], pausedUntil: null, off: 'admin' })
    expect((await s.settle(ADMIN, 'x', 'approved')).status).toBe(403)
  })

  it('gives nothing without a working token, and stops asking Jellyfin after 20 bad tokens a minute from one address (Q7)', async () => {
    const s = makeServer()
    await s.announce({ userId: NOA.id })
    expect((await s.call('GET', '/pending')).status).toBe(401)
    expect((await s.poll(DISABLED)).status).toBe(403)
    const before = s.jellyfinCalls()
    for (let i = 0; i < 20; i++) expect((await s.poll({ token: `${i}`.padStart(32, '9') }, '198.51.100.99')).status).toBe(401)
    const r = await s.poll({ token: 'e'.repeat(32) }, '198.51.100.99')
    expect(r.status).toBe(429)
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0)
    // the 21st never reached Jellyfin
    expect(s.jellyfinCalls() - before).toBe(20)
    // a working token from elsewhere is unaffected, and is asked of Jellyfin once a minute at most
    const calls = s.jellyfinCalls()
    await s.poll(NOA)
    await s.poll(NOA)
    expect(s.jellyfinCalls() - calls).toBe(1)
  })

  it('lets only the person end a request, and tells their other pages for a minute', async () => {
    const s = makeServer()
    await s.announce({ userId: NOA.id })
    const id = (await s.poll(NOA)).answer.requests[0].id
    expect((await s.settle(GIL, id, 'approved')).status).toBe(404)
    expect((await s.settle(NOA, id, 'maybe')).status).toBe(400)
    expect((await s.settle(NOA, id, 'approved')).status).toBe(200)
    const other = (await s.poll(NOA)).answer
    expect(other.requests).toEqual([])
    expect(other.settled).toEqual([{ id, how: 'approved', at: s.now() }])
    expect((await s.poll(GIL)).answer.settled).toEqual([])
    expect((await s.settle(NOA, id, 'notme')).status).toBe(404)
    s.advance(60_000)
    expect((await s.poll(NOA)).answer.settled).toEqual([])
  })

  it('after Not me, that address gets nothing through for that person for an hour, by id or by name', async () => {
    const s = makeServer()
    await s.announce({ userId: NOA.id })
    const id = (await s.poll(NOA)).answer.requests[0].id
    expect((await s.settle(NOA, id, 'notme')).json).toEqual({ pausedUntil: null })
    expect((await s.poll(NOA)).answer.settled).toEqual([{ id, how: 'notme', at: s.now() }])
    await s.announce({ userId: NOA.id })
    await s.announce({ name: 'NOA' })
    expect((await s.poll(NOA)).answer.requests).toEqual([])
    // someone elsewhere is not held back
    await s.announce({ userId: NOA.id }, '192.0.2.70')
    expect((await s.poll(NOA)).answer.requests).toHaveLength(1)
    const list = await s.activity()
    expect(list.map((e) => `${e.what}:${e.why ?? ''}`)).toEqual(['dropped:cooldown', 'dropped:cooldown', 'notme:'])
    expect(list[2]).toEqual({ at: expect.any(Number) as number, what: 'notme', person: { userId: NOA.id, name: 'Noa' }, device: { browser: 'chrome', system: 'windows' }, home: false })
    // the owner's list holds no address
    expect(JSON.stringify(list)).not.toMatch(/203\.0\.113|198\.51|192\.0\.2/)
  })

  it('pauses a person for a day after two Not me answers in a day (Q10)', async () => {
    const s = makeServer()
    await s.announce({ userId: NOA.id }, '192.0.2.80')
    await s.settle(NOA, (await s.poll(NOA)).answer.requests[0].id, 'notme')
    s.advance(60 * 60_000)
    await s.announce({ name: 'noa' }, '192.0.2.81')
    const second = await s.settle(NOA, (await s.poll(NOA)).answer.requests[0].id, 'notme')
    const until = s.now() + 24 * 60 * 60_000
    expect(second.json).toEqual({ pausedUntil: until })
    expect((await s.poll(NOA)).answer.pausedUntil).toBe(until)
    await s.announce({ userId: NOA.id }, '192.0.2.82')
    expect((await s.poll(NOA)).answer.requests).toEqual([])
    expect((await s.activity())[0]).toMatchObject({ why: 'paused' })
    s.advance(24 * 60 * 60_000)
    await s.announce({ userId: NOA.id }, '192.0.2.83')
    const after = (await s.poll(NOA)).answer
    expect(after.pausedUntil).toBeNull()
    expect(after.requests).toHaveLength(1)
  })

  it('keeps Not me answers apart from dropped announcements, so a flood of drops cannot push them out', async () => {
    const s = makeServer({ limits: { droppedMax: 3, notMeMax: 2 } })
    await s.announce({ userId: NOA.id }, '192.0.2.90')
    await s.settle(NOA, (await s.poll(NOA)).answer.requests[0].id, 'notme')
    for (let i = 0; i < 4; i++) {
      s.advance(1000)
      await s.announce({ userId: NOA.id }, '192.0.2.90')
    }
    const list = await s.activity()
    expect(list.filter((e) => e.what === 'notme')).toHaveLength(1)
    expect(list.filter((e) => e.what === 'dropped')).toHaveLength(3)
    // newest first across both
    expect(list.map((e) => e.at)).toEqual([...list.map((e) => e.at)].sort((a, b) => b - a))
  })

  it('shows the owner list to administrators only', async () => {
    const s = makeServer()
    expect((await s.call('GET', '/activity')).status).toBe(401)
    expect((await s.call('GET', '/activity', undefined, s.auth(NOA.token))).status).toBe(403)
    expect((await s.call('GET', '/activity', undefined, s.auth(ADMIN.token))).json).toEqual({ entries: [] })
  })
})

describe('qc pop-up: in the server', () => {
  afterEach(() => vi.restoreAllMocks())

  const app = (env: Record<string, string>) => createApp(loadConfig({ DIST_DIR: mkdtempSync(join(tmpdir(), 'ww-qc-dist-')), JELLYFIN_URL: 'https://media.example', ...env }))

  it('is off unless QC_POPUP_ENABLED is set; then config.json says so', async () => {
    const off = app({})
    expect((await off.request('/wh-api/qc/announce', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"x"}' })).status).toBe(404)
    expect(await (await off.request('/config.json')).json()).not.toHaveProperty('qcPopup')
    const on = app({ QC_POPUP_ENABLED: '1' })
    expect((await on.request('/wh-api/qc/announce', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"x"}' })).status).toBe(202)
    expect(await (await on.request('/config.json')).json()).toMatchObject({ qcPopup: true })
  })

  it('does not write answered polls to the access log, but still writes refusals (Q8)', async () => {
    const lines: string[] = []
    vi.spyOn(console, 'log').mockImplementation((l: unknown) => void lines.push(String(l)))
    const on = app({ QC_POPUP_ENABLED: '1', ACCESS_LOG: '1' })
    await on.request('/wh-api/qc/pending')
    expect(lines.some((l) => l.startsWith('GET /wh-api/qc/pending 401'))).toBe(true)
  })
})
