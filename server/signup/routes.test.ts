// @vitest-environment node
// Tests of /wh-api/signup over HTTP: the public form with a real (tiny) proof of work, the approval and reset paths with a fake Jellyfin admin check, what is stored on disk, restarts, limits and refusals.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { solveChallenge, type Challenge } from 'altcha-lib'
import { deriveKey } from 'altcha-lib/algorithms/sha'
import { describe, expect, it } from 'vitest'
import { defaultSignupSettings, type SignupData } from '../../src/api/signup/engine.ts'
import type { SignupRow, SignupSettings } from '../../src/api/signup/types.ts'
import { createApp } from '../app.ts'
import { loadConfig } from '../config.ts'
import { createAdminCheck } from '../adminCheck.ts'
import { openJsonStore } from '../dataStore.ts'
import { createBotCheck } from './botCheck.ts'
import { noMail } from './mail.ts'
import { createSignupRoutes, reviveSignupData, type SignupRouteDeps } from './routes.ts'
import { createSignupSecrets } from './secrets.ts'

const ADMIN_TOKEN = 'a'.repeat(32)
const USER_TOKEN = 'b'.repeat(32)
const OTHER_ADMIN_TOKEN = 'd'.repeat(32)
const ADMIN_ID = '0123456789abcdef0123456789abcdef'
const HOST = 'app.example'
const OTP = 'one-time-password-0123456789abcd'

/** Jellyfin's /Users/Me as the admin check sees it: one administrator token, one ordinary user token. */
const fakeJellyfin = (async (_u: string | URL | Request, init?: RequestInit) => {
  const auth = new Headers(init?.headers).get('authorization') ?? ''
  if (auth === `MediaBrowser Token="${ADMIN_TOKEN}"`) return Response.json({ Id: ADMIN_ID, Policy: { IsAdministrator: true } })
  if (auth === `MediaBrowser Token="${USER_TOKEN}"`) return Response.json({ Id: 'c'.repeat(32), Policy: { IsAdministrator: false } })
  if (auth === `MediaBrowser Token="${OTHER_ADMIN_TOKEN}"`) return Response.json({ Id: 'e'.repeat(32), Policy: { IsAdministrator: true } })
  return new Response('', { status: 401 })
}) as typeof fetch

function makeServer(opts: { dir?: string; limits?: SignupRouteDeps['limits']; now?: () => number; events?: SignupRouteDeps['events']; checkAdmin?: SignupRouteDeps['checkAdmin'] } = {}) {
  const dir = opts.dir ?? mkdtempSync(join(tmpdir(), 'ww-signup-'))
  const secrets = createSignupSecrets(Buffer.alloc(32, 3))
  const store = openJsonStore<SignupData>({ dir, name: 'signup.json', init: () => ({ settings: defaultSignupSettings(), requests: [] }), revive: reviveSignupData })
  const lines: string[] = []
  const app = createSignupRoutes({
    cfg: { trustProxy: true, signup: { secret: Buffer.alloc(32, 3), publicUrl: 'https://app.example', jellyfinInternalUrl: 'http://jf.internal' } },
    store,
    secrets,
    botCheck: createBotCheck({ secret: secrets.altchaSecret, keySecret: secrets.altchaKeySecret, counterMin: 1, counterMax: 20 }),
    checkAdmin: opts.checkAdmin ?? createAdminCheck({ jellyfinUrl: 'http://jf.internal', fetchImpl: fakeJellyfin }),
    mailer: noMail,
    log: (l) => lines.push(l),
    now: opts.now,
    limits: { form: 100, formDay: 100, formAll: 100, ...opts.limits },
    events: opts.events,
  })
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const h: Record<string, string> = { host: HOST, ...headers }
    if (body !== undefined && !('content-type' in h)) h['content-type'] = 'application/json'
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) })
    const text = await res.text()
    return { status: res.status, headers: res.headers, json: text ? (JSON.parse(text) as Record<string, unknown>) : null }
  }
  const admin = { authorization: `MediaBrowser Client="Wholphin Web", Device="Edge", DeviceId="d1", Version="1", Token="${ADMIN_TOKEN}"` }
  return { dir, app, call, admin, lines, file: () => readFileSync(join(dir, 'signup.json'), 'utf8') }
}

type Server = ReturnType<typeof makeServer>

async function solved(s: Server): Promise<string> {
  const c = await s.call('GET', '/challenge')
  const challenge = c.json as unknown as Challenge
  const solution = await solveChallenge({ challenge, deriveKey })
  return Buffer.from(JSON.stringify({ challenge, solution })).toString('base64')
}

async function open(s: Server, change: Partial<SignupSettings> = { open: true, resetOpen: true }) {
  const cur = await s.call('GET', '/admin/settings', undefined, s.admin)
  const put = await s.call('PUT', '/admin/settings', { ...cur.json, ...change }, s.admin)
  expect(put.status).toBe(200)
}

const form = (altcha: string, over: Record<string, unknown> = {}) => ({ username: 'Dana', language: 'he', note: 'Avi’s sister', email: null, altcha, website: '', elapsedMs: 8000, ...over })

describe('/wh-api/signup: public side', () => {
  it('starts closed, and turns away a form while closed', async () => {
    const s = makeServer()
    expect((await s.call('GET', '/info')).json).toEqual({ open: false, resetOpen: false, askEmail: false, requireEmail: false, requireNote: true, languages: ['he', 'en'] })
    const r = await s.call('POST', '/', form(await solved(s)))
    expect(r).toMatchObject({ status: 409, json: { code: 'closed' } })
    expect(r.headers.get('cache-control')).toBe('no-store')
  })

  it('needs a solved, unused bot check', async () => {
    const s = makeServer()
    await open(s)
    expect((await s.call('POST', '/', form('nonsense'))).json).toMatchObject({ code: 'bot_check_failed' })
    const altcha = await solved(s)
    expect((await s.call('POST', '/', form(altcha))).status).toBe(200)
    expect((await s.call('POST', '/', form(altcha, { username: 'Twice' }))).json).toMatchObject({ code: 'bot_check_failed' })
  })

  it('answers a filled honeypot like a success without a bot check, and stores nothing', async () => {
    const s = makeServer()
    await open(s)
    const r = await s.call('POST', '/', form('', { website: 'http://spam' }))
    expect(r.status).toBe(200)
    expect(typeof r.json?.ticket).toBe('string')
    expect((await s.call('GET', '/admin/requests', undefined, s.admin)).json).toEqual([])
  })

  it('refuses other sites, bodies that are not JSON, and big bodies', async () => {
    const s = makeServer()
    await open(s)
    expect((await s.call('POST', '/', form('x'), { origin: 'https://evil.example' })).json).toMatchObject({ code: 'cross_origin' })
    expect((await s.call('POST', '/status', { ticket: 'x'.repeat(43) }, { origin: `https://${HOST}` })).status).toBe(404)
    expect((await s.call('POST', '/', 'ticket=1', { 'content-type': 'application/x-www-form-urlencoded' })).json).toMatchObject({ code: 'invalid' })
    expect((await s.call('POST', '/', '{not json')).json).toMatchObject({ code: 'invalid' })
    expect((await s.call('POST', '/', form('x', { note: 'x'.repeat(5000) }))).status).toBe(413)
  })

  it('limits each address by the right-most forwarded address, which a client cannot choose', async () => {
    const s = makeServer({ limits: { form: 1 } })
    await open(s)
    const first = await s.call('POST', '/', form(await solved(s)), { 'x-forwarded-for': '203.0.113.9, 198.51.100.7' })
    expect(first.status).toBe(200)
    const again = await s.call('POST', '/', form(await solved(s), { username: 'Other' }), { 'x-forwarded-for': '192.0.2.1, 198.51.100.7' })
    expect(again.status).toBe(429)
    expect(again.json).toMatchObject({ code: 'rate_limited' })
    expect(Number(again.headers.get('retry-after'))).toBeGreaterThan(0)
    expect((await s.call('POST', '/', form(await solved(s), { username: 'Third' }), { 'x-forwarded-for': '198.51.100.8' })).status).toBe(200)
  })
})

describe('/wh-api/signup: junk and limits (security review F4)', () => {
  it('counts nothing for requests without a solved bot check', async () => {
    const s = makeServer({ limits: { form: 1 } })
    await open(s)
    for (let i = 0; i < 5; i++) expect((await s.call('POST', '/', form('junk'), { 'x-forwarded-for': '198.51.100.7' })).json).toMatchObject({ code: 'bot_check_failed' })
    expect((await s.call('POST', '/', form(await solved(s)), { 'x-forwarded-for': '198.51.100.7' })).status).toBe(200)
  })

  it('limits one IPv6 /64 as one address', async () => {
    const s = makeServer({ limits: { form: 1 } })
    await open(s)
    expect((await s.call('POST', '/', form(await solved(s)), { 'x-forwarded-for': '2001:db8:1:2::1' })).status).toBe(200)
    expect((await s.call('POST', '/', form(await solved(s), { username: 'Other' }), { 'x-forwarded-for': '2001:db8:1:2:ffff::9' })).status).toBe(429)
    expect((await s.call('POST', '/', form(await solved(s), { username: 'Third' }), { 'x-forwarded-for': '2001:db8:1:3::1' })).status).toBe(200)
  })

  it('uses up the ceiling for everyone only with stored requests', async () => {
    const s = makeServer({ limits: { formAll: 1 } })
    await open(s)
    // a solved check with an unusable name is refused by the rules, and does not use up the ceiling
    expect((await s.call('POST', '/', form(await solved(s), { username: 'x' }))).json).toMatchObject({ code: 'invalid' })
    expect((await s.call('POST', '/', form(await solved(s)))).status).toBe(200)
    expect((await s.call('POST', '/', form(await solved(s), { username: 'Other' }))).json).toMatchObject({ code: 'rate_limited' })
  })
})

describe('/wh-api/signup: asking again (owner: as often as they like; only robots must not fill the lists)', () => {
  const ip = { 'x-forwarded-for': '198.51.100.20' }
  const pendingRows = async (s: Server) =>
    ((await s.call('GET', '/admin/requests', undefined, s.admin)).json as unknown as SignupRow[]).filter((r) => r.state === 'pending')

  it('a repeat from the same browser for the same name replaces its pending request, is not counted, and gets a fresh ticket', async () => {
    const s = makeServer({ limits: { form: 1 } })
    await open(s)
    const first = await s.call('POST', '/', form(await solved(s), { deviceId: 'browser-1', note: 'first' }), ip)
    expect(first.status).toBe(200)
    // the same browser, the same name (any case): replaced, as often as they like, even past the limit of 1
    let last = first
    for (const note of ['second', 'third', 'fourth']) {
      last = await s.call('POST', '/', form(await solved(s), { deviceId: 'browser-1', username: 'DANA', note }), ip)
      expect(last.status).toBe(200)
    }
    const rows = await pendingRows(s)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ username: 'DANA', note: 'fourth' })
    // only the newest ticket works
    expect((await s.call('POST', '/status', { ticket: first.json?.ticket })).status).toBe(404)
    expect((await s.call('POST', '/status', { ticket: last.json?.ticket })).json).toMatchObject({ state: 'pending' })
    // a new name from that address is still a new request, and meets the limit
    expect((await s.call('POST', '/', form(await solved(s), { deviceId: 'browser-1', username: 'Other' }), ip)).status).toBe(429)
  })

  it('another browser, or another name, is a new request', async () => {
    const s = makeServer()
    await open(s)
    await s.call('POST', '/', form(await solved(s), { deviceId: 'browser-1' }), ip)
    await s.call('POST', '/', form(await solved(s), { deviceId: 'browser-2' }), ip)
    await s.call('POST', '/', form(await solved(s), { deviceId: 'browser-1', username: 'Noa' }), ip)
    expect(await pendingRows(s)).toHaveLength(3)
  })

  it('a reset asked again from the same browser replaces its pending reset', async () => {
    const s = makeServer({ limits: { form: 1 } })
    await open(s)
    const reset = (note: string) => ({ username: 'Gil', language: 'en', note, deviceId: 'dev-9', deviceName: 'Edge', website: '', elapsedMs: 6000 })
    expect((await s.call('POST', '/reset', { ...reset('one'), altcha: await solved(s) }, ip)).status).toBe(200)
    expect((await s.call('POST', '/reset', { ...reset('two'), altcha: await solved(s) }, ip)).status).toBe(200)
    const rows = await pendingRows(s)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'reset', note: 'two' })
  })

  it('lets one address (a whole home) ask well beyond the old 3 an hour by default', async () => {
    const s = makeServer({ limits: { form: undefined, formDay: undefined } })
    await open(s)
    for (let i = 0; i < 6; i++) {
      expect((await s.call('POST', '/', form(await solved(s), { username: `Person${i}`, deviceId: `browser-${i}` }), ip)).status).toBe(200)
    }
  })

  it('tells how long to wait when a limit is reached', async () => {
    const s = makeServer({ limits: { form: 1 } })
    await open(s)
    await s.call('POST', '/', form(await solved(s)), ip)
    const refused = await s.call('POST', '/', form(await solved(s), { username: 'Other' }), ip)
    expect(refused.status).toBe(429)
    const wait = Number(refused.headers.get('retry-after'))
    expect(wait).toBeGreaterThan(0)
    expect(wait).toBeLessThanOrEqual(3600)
  })
})

describe('/wh-api/signup: a reset from a device the account never used (security review F3)', () => {
  it('retires the asking device on approve with deliver link; only the owner\'s new link opens it', async () => {
    const s = makeServer()
    await open(s)
    const ticket = (await s.call('POST', '/reset', { username: 'Gil', language: 'en', note: 'Call me', deviceId: 'never-seen', deviceName: 'Edge', altcha: await solved(s), website: '', elapsedMs: 6000 })).json?.ticket as string
    const [row] = (await s.call('GET', '/admin/requests', undefined, s.admin)).json as unknown as SignupRow[]
    await s.call('POST', `/admin/requests/${row.id}/begin`, { username: 'Gil' }, s.admin)
    await s.call('POST', `/admin/requests/${row.id}/progress`, { jellyfinUserId: 'jf-gil' }, s.admin)
    expect((await s.call('POST', `/admin/requests/${row.id}/approve`, { jellyfinUserId: 'jf-gil', oneTimePassword: OTP, presets: [], deliver: 'post' }, s.admin)).json).toMatchObject({ code: 'invalid' })
    const approved = await s.call('POST', `/admin/requests/${row.id}/approve`, { jellyfinUserId: 'jf-gil', oneTimePassword: OTP, presets: [], deliver: 'link' }, s.admin)
    expect(approved.json).toMatchObject({ state: 'approved', deliver: 'link' })
    // the asking device learns nothing and gets nothing
    expect((await s.call('POST', '/status', { ticket })).json).toMatchObject({ code: 'not_found' })
    expect((await s.call('POST', '/claim', { ticket })).json).toMatchObject({ code: 'not_found' })
    expect((await s.call('POST', `/admin/requests/${row.id}/renew`, { oneTimePassword: 'renewed-one-time-password-01' }, s.admin)).json).toMatchObject({ code: 'wrong_state' })
    const link = (await s.call('POST', `/admin/requests/${row.id}/link`, {}, s.admin)).json as { url: string }
    const fresh = link.url.split('#t=')[1]
    expect((await s.call('POST', '/claim', { ticket: fresh })).json).toEqual({ username: 'Gil', oneTimePassword: OTP })
  })

  it('keeps the asking device when it is one the account used (deliver device, or missing)', async () => {
    const s = makeServer()
    await open(s)
    const ticket = (await s.call('POST', '/reset', { username: 'Gil', language: 'en', note: 'Call me', deviceId: 'known', deviceName: 'TV', altcha: await solved(s), website: '', elapsedMs: 6000 })).json?.ticket as string
    const [row] = (await s.call('GET', '/admin/requests', undefined, s.admin)).json as unknown as SignupRow[]
    await s.call('POST', `/admin/requests/${row.id}/begin`, { username: 'Gil' }, s.admin)
    await s.call('POST', `/admin/requests/${row.id}/progress`, { jellyfinUserId: 'jf-gil' }, s.admin)
    expect((await s.call('POST', `/admin/requests/${row.id}/approve`, { jellyfinUserId: 'jf-gil', oneTimePassword: OTP, presets: [], deliver: 'device' }, s.admin)).json).toMatchObject({ deliver: 'device' })
    expect((await s.call('POST', '/claim', { ticket })).json).toEqual({ username: 'Gil', oneTimePassword: OTP })
  })
})

describe('/wh-api/signup: administrators', () => {
  it('needs an administrator signed in to Jellyfin', async () => {
    const s = makeServer()
    expect((await s.call('GET', '/admin/count')).json).toMatchObject({ code: 'unauthorized' })
    expect((await s.call('GET', '/admin/count', undefined, { authorization: `MediaBrowser Token="${USER_TOKEN}"` })).json).toMatchObject({ code: 'forbidden' })
    expect((await s.call('GET', '/admin/count', undefined, s.admin)).json).toEqual({ pending: 0, unfinished: 0, approvedWaiting: 0, resetsPending: 0 })
  })

  it('runs a sign-up from the form to done, keeping secrets unreadable on disk and across a restart', async () => {
    const s = makeServer()
    await open(s, { open: true, askEmail: true })
    const sent = await s.call('POST', '/', form(await solved(s), { email: 'Dana@Example.com' }))
    const ticket = sent.json?.ticket as string
    expect((await s.call('POST', '/status', { ticket })).json).toEqual({ kind: 'signup', state: 'pending', username: null, linkExpired: false, linkAsked: false })

    const [row] = (await s.call('GET', '/admin/requests?state=pending', undefined, s.admin)).json as unknown as SignupRow[]
    expect(row).toMatchObject({ username: 'Dana', email: 'dana@example.com', canNotify: false })
    expect((await s.call('POST', `/admin/requests/${row.id}/begin`, { username: 'Dana K' }, s.admin)).json).toMatchObject({ state: 'approving', lease: { by: ADMIN_ID } })
    await s.call('POST', `/admin/requests/${row.id}/progress`, { jellyfinUserId: 'jf-1' }, s.admin)
    const approved = await s.call('POST', `/admin/requests/${row.id}/approve`, { jellyfinUserId: 'jf-1', oneTimePassword: OTP, presets: [] }, s.admin)
    expect(approved.json).toMatchObject({ state: 'approved', decidedBy: ADMIN_ID, mailState: 'none' })

    const disk = s.file()
    expect(disk).not.toContain(OTP)
    expect(disk).not.toContain(ticket)
    expect(disk.toLowerCase()).not.toContain('dana@example.com')
    expect(s.lines.join('\n')).not.toMatch(/Dana|example\.com|one-time/)

    // a restart reads the same file with the same secret
    const again = makeServer({ dir: s.dir })
    expect((await again.call('POST', '/claim', { ticket })).json).toEqual({ username: 'Dana K', oneTimePassword: OTP })
    expect((await again.call('POST', '/done', { ticket })).status).toBe(204)
    expect((await again.call('POST', '/status', { ticket })).json).toEqual({ kind: 'signup', state: 'done', username: 'Dana K', linkExpired: false, linkAsked: false })
    expect(again.file()).not.toContain('"oneTimePassword":"v1.')
  })

  it('gives a second administrator 409 lease_taken through the same server', async () => {
    const s = makeServer()
    await open(s)
    await s.call('POST', '/', form(await solved(s)))
    const [row] = (await s.call('GET', '/admin/requests', undefined, s.admin)).json as unknown as SignupRow[]
    await s.call('POST', `/admin/requests/${row.id}/begin`, { username: 'Dana' }, s.admin)
    const other = { authorization: `MediaBrowser Token="${OTHER_ADMIN_TOKEN}"` }
    const taken = await s.call('POST', `/admin/requests/${row.id}/begin`, { username: 'Dana' }, other)
    expect(taken).toMatchObject({ status: 409, json: { code: 'lease_taken' } })
    // the holder goes on; a second, different account is refused
    expect((await s.call('POST', `/admin/requests/${row.id}/progress`, { jellyfinUserId: 'jf-x' }, s.admin)).status).toBe(200)
    expect((await s.call('POST', `/admin/requests/${row.id}/approve`, { jellyfinUserId: 'jf-y', oneTimePassword: OTP, presets: [] }, s.admin)).json).toMatchObject({ code: 'wrong_state' })
  })

  it('takes a password reset into the same list and approves it for the named account', async () => {
    const s = makeServer()
    await open(s)
    const sent = await s.call('POST', '/reset', { username: 'Gil', language: 'en', note: 'Call me', deviceId: 'dev-1', deviceName: 'Edge', altcha: await solved(s), website: '', elapsedMs: 6000 })
    expect(sent.status).toBe(200)
    const ticket = sent.json?.ticket as string
    const [row] = (await s.call('GET', '/admin/requests', undefined, s.admin)).json as unknown as SignupRow[]
    expect(row).toMatchObject({ kind: 'reset', username: 'Gil', deviceId: 'dev-1', openForName: 1 })
    expect((await s.call('GET', '/admin/count', undefined, s.admin)).json).toMatchObject({ pending: 1, resetsPending: 1 })
    expect((await s.call('POST', `/admin/requests/${row.id}/begin`, { username: 'Someone' }, s.admin)).json).toMatchObject({ code: 'invalid' })
    await s.call('POST', `/admin/requests/${row.id}/begin`, { username: 'gil' }, s.admin)
    await s.call('POST', `/admin/requests/${row.id}/progress`, { jellyfinUserId: 'jf-gil' }, s.admin)
    await s.call('POST', `/admin/requests/${row.id}/approve`, { jellyfinUserId: 'jf-gil', oneTimePassword: OTP, presets: [] }, s.admin)
    expect((await s.call('POST', '/claim', { ticket })).json).toEqual({ username: 'Gil', oneTimePassword: OTP })
  })

  it('lets the person ask for a new link once it expired, and renews it on the same ticket', async () => {
    let now = Date.UTC(2026, 11, 8)
    const s = makeServer({ now: () => now })
    await open(s)
    const ticket = (await s.call('POST', '/', form(await solved(s)))).json?.ticket as string
    const [row] = (await s.call('GET', '/admin/requests', undefined, s.admin)).json as unknown as SignupRow[]
    await s.call('POST', `/admin/requests/${row.id}/begin`, { username: 'Dana' }, s.admin)
    await s.call('POST', `/admin/requests/${row.id}/progress`, { jellyfinUserId: 'jf-1' }, s.admin)
    await s.call('POST', `/admin/requests/${row.id}/approve`, { jellyfinUserId: 'jf-1', oneTimePassword: OTP, presets: [] }, s.admin)
    expect((await s.call('POST', '/new-link', { ticket })).json).toMatchObject({ code: 'wrong_state' })
    now += 8 * 24 * 3_600_000
    expect((await s.call('POST', '/status', { ticket })).json).toMatchObject({ state: 'approved', linkExpired: true })
    expect((await s.call('POST', '/new-link', { ticket })).status).toBe(204)
    expect((await s.call('POST', '/status', { ticket })).json).toMatchObject({ linkAsked: true })
    const renewed = await s.call('POST', `/admin/requests/${row.id}/renew`, { oneTimePassword: 'renewed-one-time-password-01' }, s.admin)
    expect(renewed.json).toMatchObject({ state: 'approved', linkAskedAt: null })
    expect((await s.call('POST', '/claim', { ticket })).json).toEqual({ username: 'Dana', oneTimePassword: 'renewed-one-time-password-01' })
  })

  it('answers 412 to stale settings, and makes a set-up link on the public address', async () => {
    const s = makeServer()
    const cur = (await s.call('GET', '/admin/settings', undefined, s.admin)).json as unknown as SignupSettings
    expect((await s.call('PUT', '/admin/settings', { ...cur, open: true }, s.admin)).status).toBe(200)
    expect((await s.call('PUT', '/admin/settings', { ...cur, open: false }, s.admin)).json).toMatchObject({ code: 'stale' })

    await s.call('POST', '/', form(await solved(s)))
    const [row] = (await s.call('GET', '/admin/requests', undefined, s.admin)).json as unknown as SignupRow[]
    await s.call('POST', `/admin/requests/${row.id}/begin`, { username: 'Dana' }, s.admin)
    await s.call('POST', `/admin/requests/${row.id}/progress`, { jellyfinUserId: 'jf-1' }, s.admin)
    await s.call('POST', `/admin/requests/${row.id}/approve`, { jellyfinUserId: 'jf-1', oneTimePassword: OTP, presets: [] }, s.admin)
    const link = (await s.call('POST', `/admin/requests/${row.id}/link`, {}, s.admin)).json as { url: string }
    expect(link.url).toMatch(/^https:\/\/app\.example\/signup\/finish#t=[\w-]{40,}$/)
    const fresh = link.url.split('#t=')[1]
    expect((await s.call('POST', '/claim', { ticket: fresh })).json).toMatchObject({ username: 'Dana' })
    expect((await s.call('DELETE', `/admin/requests/${row.id}`, undefined, s.admin)).status).toBe(204)
    expect((await s.call('POST', '/claim', { ticket: fresh })).json).toMatchObject({ code: 'not_found' })
  })
})

describe('reading an older data file', () => {
  it('keeps its settings and fills a field added later (lockoutAfter: never)', () => {
    const old: Record<string, unknown> = { ...defaultSignupSettings(), open: true, version: 4 }
    delete old.lockoutAfter
    const d = reviveSignupData({ settings: old, requests: [{ id: 'x', state: 'pending' }, { nonsense: true }] })
    expect(d.settings).toMatchObject({ open: true, version: 4, lockoutAfter: -1 })
    expect(d.requests.map((r) => [r.id, r.kind])).toEqual([['x', 'signup']])
  })
})

describe('mounted in the app', () => {
  const dist = mkdtempSync(join(tmpdir(), 'ww-dist-'))

  it('answers JSON 404 for /wh-api when sign-up is off, never index.html', async () => {
    const app = createApp(loadConfig({ DIST_DIR: dist, JELLYFIN_URL: 'https://media.example' }))
    const res = await app.request('/wh-api/signup/info')
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ code: 'not_found' })
    expect('signup' in (await (await app.request('/config.json')).json())).toBe(false)
  })

  it('serves the routes when SIGNUP_ENABLED, and still 404s unknown /wh-api paths', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'ww-data-'))
    const app = createApp(
      loadConfig({ DIST_DIR: dist, JELLYFIN_URL: 'https://media.example', SIGNUP_ENABLED: '1', DATA_DIR: dataDir, SIGNUP_SECRET: Buffer.alloc(32, 1).toString('base64'), SIGNUP_PUBLIC_URL: 'https://app.example' }),
    )
    expect(await (await app.request('/wh-api/signup/info')).json()).toMatchObject({ open: false })
    // publicUrl: where the Quick Connect QR sends a phone (SIGNUP_PUBLIC_URL)
    expect(await (await app.request('/config.json')).json()).toMatchObject({ signup: true, publicUrl: 'https://app.example' })
    expect((await app.request('/wh-api/nothing')).status).toBe(404)
    // the data file appears on the first change only
    expect(() => readFileSync(join(dataDir, 'signup.json'))).toThrow()
  })
})

/** Reads a Server-Sent Events response as it arrives: each event as "name data". */
function sse(res: Response) {
  const reader = res.body!.getReader()
  const dec = new TextDecoder()
  let buf = ''
  let closed = false
  const events: string[] = []
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        let i: number
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i)
          buf = buf.slice(i + 2)
          const ev = /^event: ?(.*)$/m.exec(block)?.[1]
          if (ev) events.push(`${ev} ${/^data: ?(.*)$/m.exec(block)?.[1] ?? ''}`)
        }
      }
    } catch {
      // cancelled
    }
    closed = true
  })()
  const settle = (ms: number) => new Promise((r) => setTimeout(r, ms))
  return {
    events,
    closed: () => closed,
    async until(pred: () => boolean, ms = 3000) {
      const end = Date.now() + ms
      while (Date.now() < end) {
        if (pred()) return true
        await settle(10)
      }
      return pred()
    },
    settle,
    cancel: () => reader.cancel().catch(() => {}),
  }
}

describe('/wh-api/signup: live status (security review 6)', () => {
  const fast = { timings: { pingMs: 40, tickMs: 50, lifetimeMs: 10_000 } }

  it('a waiting device hears "changed" at once, again when its request changes, and the stream ends with it', async () => {
    const s = makeServer({ events: fast })
    await open(s)
    const ticket = (await s.call('POST', '/', form(await solved(s), { deviceId: 'b1' }))).json?.ticket as string
    const res = await s.app.request('/events', { method: 'POST', headers: { host: HOST, 'content-type': 'application/json' }, body: JSON.stringify({ ticket }) })
    expect(res.headers.get('content-type')).toContain('text/event-stream')
    const st = sse(res)
    expect(await st.until(() => st.events.length === 1)).toBe(true)
    expect(st.events[0]).toBe('changed {}')
    await s.call('POST', '/withdraw', { ticket })
    expect(await st.until(() => st.events.length === 2)).toBe(true)
    // withdrawn is the request's last word: the stream closes after telling it
    expect(await st.until(() => st.closed())).toBe(true)
  })

  it('L1: a ticket that stopped working (a repeat replaced it) closes in silence', async () => {
    const s = makeServer({ events: fast })
    await open(s)
    const ticket = (await s.call('POST', '/', form(await solved(s), { deviceId: 'b1' }))).json?.ticket as string
    const st = sse(await s.app.request('/events', { method: 'POST', headers: { host: HOST, 'content-type': 'application/json' }, body: JSON.stringify({ ticket }) }))
    await st.until(() => st.events.length === 1)
    await s.call('POST', '/', form(await solved(s), { deviceId: 'b1', note: 'again' }))
    expect(await st.until(() => st.closed())).toBe(true)
    expect(st.events).toEqual(['changed {}'])
  })

  it('L3: says nothing about other requests, nor on a timer tick with no change', async () => {
    const s = makeServer({ events: fast })
    await open(s)
    const ticket = (await s.call('POST', '/', form(await solved(s), { deviceId: 'b1' }))).json?.ticket as string
    const st = sse(await s.app.request('/events', { method: 'POST', headers: { host: HOST, 'content-type': 'application/json' }, body: JSON.stringify({ ticket }) }))
    await st.until(() => st.events.length === 1)
    await s.call('POST', '/', form(await solved(s), { deviceId: 'b2', username: 'Noa' }))
    await s.call('POST', '/reset', { username: 'Gil', language: 'en', note: 'Call me', deviceId: 'd9', deviceName: 'Edge', altcha: await solved(s), website: '', elapsedMs: 6000 })
    await st.settle(300)
    expect(st.events).toEqual(['changed {}'])
    expect(st.closed()).toBe(false)
    await st.cancel()
  })

  it('an unknown ticket gets 404 and no stream; a ticket opens at most 2 streams (the newest closes the oldest)', async () => {
    const s = makeServer({ events: fast })
    await open(s)
    expect((await s.app.request('/events', { method: 'POST', headers: { host: HOST, 'content-type': 'application/json' }, body: JSON.stringify({ ticket: 'x'.repeat(43) }) })).status).toBe(404)
    const ticket = (await s.call('POST', '/', form(await solved(s), { deviceId: 'b1' }))).json?.ticket as string
    const openOne = async () => sse(await s.app.request('/events', { method: 'POST', headers: { host: HOST, 'content-type': 'application/json' }, body: JSON.stringify({ ticket }) }))
    const a = await openOne()
    const b = await openOne()
    await a.until(() => a.events.length === 1)
    const c = await openOne()
    expect(await a.until(() => a.closed())).toBe(true)
    expect(b.closed()).toBe(false)
    await b.cancel()
    await c.cancel()
  })

  it('the admin panel hears the revision at once and on every change; others are refused', async () => {
    const s = makeServer({ events: fast })
    await open(s)
    expect((await s.app.request('/admin/events', { headers: { host: HOST, authorization: `MediaBrowser Token="${USER_TOKEN}"` } })).status).toBe(403)
    const st = sse(await s.app.request('/admin/events', { headers: { host: HOST, ...s.admin } }))
    await st.until(() => st.events.length === 1)
    const first = JSON.parse(st.events[0].split(' ')[1]).rev as number
    await s.call('POST', '/', form(await solved(s), { deviceId: 'b1' }))
    expect(await st.until(() => st.events.length === 2)).toBe(true)
    expect(JSON.parse(st.events[1].split(' ')[1]).rev).toBeGreaterThan(first)
    // a read changes nothing: no event
    await s.call('GET', '/admin/requests', undefined, s.admin)
    await st.settle(150)
    expect(st.events).toHaveLength(2)
    await st.cancel()
  })

  it('an administrator who is no longer one loses the stream at the next ping', async () => {
    let allowed = true
    const s = makeServer({ events: fast, checkAdmin: async () => (allowed ? { ok: true, userId: ADMIN_ID } : { ok: false, reason: 'forbidden' }) })
    const st = sse(await s.app.request('/admin/events', { headers: { host: HOST, ...s.admin } }))
    await st.until(() => st.events.length === 1)
    allowed = false
    expect(await st.until(() => st.closed())).toBe(true)
  })
})
