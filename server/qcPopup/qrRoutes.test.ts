// Tests for one-tap QR sign-in on the server: numbers only at home, never the code, one use, 60 s; one tap only for a signed-in non-administrator at home with a number issued at home; every no looks the same.
import { describe, expect, it } from 'vitest'
import type { QcQrCheck, QcQrIssue } from '../../src/api/qcPopup/types.ts'
import { createHomeTest } from './home.ts'
import { createQcQrRoutes, type QcQrRouteDeps } from './qrRoutes.ts'
import { createUserCheck } from './userCheck.ts'

const HOST = 'app.example'
const NOA = { token: 'b'.repeat(32), id: 'c'.repeat(32), name: 'Noa' }
const ADMIN = { token: 'a'.repeat(32), id: '0123456789abcdef0123456789abcdef', name: 'Owner' }
const TV_UA = 'Mozilla/5.0 (Linux; Android 12; BRAVIA 4K VH2) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
const HOME_LAN = '192.168.1.40'
const HOME_PUBLIC = '203.0.113.20'
const AWAY = '198.51.100.7'

function makeServer(opts: { limits?: QcQrRouteDeps['limits']; enabled?: boolean } = {}) {
  let t = Date.UTC(2026, 11, 8, 20)
  const now = () => t
  const fakeJellyfin = (async (_u: string | URL | Request, init?: RequestInit) => {
    const auth = new Headers(init?.headers).get('authorization') ?? ''
    if (auth === `MediaBrowser Token="${NOA.token}"`) return Response.json({ Id: NOA.id, Name: NOA.name, Policy: { IsAdministrator: false } })
    if (auth === `MediaBrowser Token="${ADMIN.token}"`) return Response.json({ Id: ADMIN.id, Name: ADMIN.name, Policy: { IsAdministrator: true } })
    return new Response('', { status: 401 })
  }) as typeof fetch
  const home = createHomeTest({
    enabled: opts.enabled ?? true,
    homeName: 'watch.example',
    interfaces: () => ({ Ethernet: [{ address: '192.168.1.10', netmask: '255.255.255.0', family: 'IPv4', internal: false, mac: '', cidr: null } as never] }),
    resolve4: async () => [HOME_PUBLIC],
    now,
  })
  const app = createQcQrRoutes({ cfg: { trustProxy: true }, checkUser: createUserCheck({ jellyfinUrl: 'http://jf.internal', fetchImpl: fakeJellyfin, now }), home, now, limits: opts.limits })
  const call = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    const h: Record<string, string> = { host: HOST, 'content-type': 'application/json', 'user-agent': TV_UA, ...headers }
    const res = await app.request(path, { method: 'POST', headers: h, body: typeof body === 'string' ? body : JSON.stringify(body) })
    const text = await res.text()
    return { status: res.status, headers: res.headers, json: text ? (JSON.parse(text) as Record<string, unknown>) : null }
  }
  const issue = async (ip: string, body: unknown = {}) => (await call('/', body, { 'x-forwarded-for': ip })).json as unknown as QcQrIssue
  const check = async (who: { token: string }, nonce: unknown, ip: string) => {
    const r = await call('/check', { nonce }, { 'x-forwarded-for': ip, authorization: `MediaBrowser Client="Wholphin Web", Token="${who.token}"` })
    return { ...r, answer: r.json as unknown as QcQrCheck }
  }
  return { call, issue, check, advance: (ms: number) => (t += ms), now }
}

const nonceOf = (x: QcQrIssue) => (x.nonce === null ? '' : x.nonce)

describe('one-tap QR: issuing numbers', () => {
  it('gives a device at home a 128-bit number for 60 s with its closed label, and takes no code', async () => {
    const s = makeServer()
    const a = await s.issue(HOME_LAN, { code: '482913' })
    expect(a).toEqual({ nonce: expect.stringMatching(/^[\w-]{22}$/) as string, expiresAt: s.now() + 60_000, device: { browser: 'chrome', system: 'tv' } })
    expect(JSON.stringify(a)).not.toContain('482913')
    expect(nonceOf(await s.issue(HOME_PUBLIC))).not.toBe('')
  })

  it('gives nothing away from home, through the proxy without a client address, or while switched off (T2, addendum 1)', async () => {
    const s = makeServer()
    expect(await s.issue(AWAY)).toEqual({ nonce: null })
    // no X-Forwarded-For behind the proxy: the client address is lost, never "home"
    expect((await s.call('/', {}, {})).json).toEqual({ nonce: null })
    expect(await s.issue('127.0.0.1')).toEqual({ nonce: null })
    const off = makeServer({ enabled: false })
    expect(await off.issue(HOME_LAN)).toEqual({ nonce: null })
  })

  it('refuses other sites and text/plain (Q6), and stops at 240 an hour per address and at the live cap', async () => {
    const s = makeServer({ limits: { issuePerHour: 2, liveMax: 3 } })
    expect((await s.call('/', '{}', { 'x-forwarded-for': HOME_LAN, 'content-type': 'text/plain' })).status).toBe(400)
    expect((await s.call('/', {}, { 'x-forwarded-for': HOME_LAN, origin: 'https://evil.example' })).status).toBe(403)
    expect(nonceOf(await s.issue(HOME_LAN))).not.toBe('')
    expect(nonceOf(await s.issue(HOME_LAN))).not.toBe('')
    expect(await s.issue(HOME_LAN)).toEqual({ nonce: null })
    expect(nonceOf(await s.issue('192.168.1.41'))).not.toBe('')
    expect(await s.issue('192.168.1.42')).toEqual({ nonce: null })
  })
})

describe('one-tap QR: checking a scanned number', () => {
  it('allows one tap at home, with the label of the device it was issued to, once', async () => {
    const s = makeServer()
    const n = nonceOf(await s.issue(HOME_LAN))
    const first = await s.check(NOA, n, HOME_PUBLIC)
    expect(first.answer).toEqual({ oneTap: true, device: { browser: 'chrome', system: 'tv' } })
    expect((await s.check(NOA, n, HOME_PUBLIC)).answer).toEqual({ oneTap: false, why: 'stale' })
  })

  it('says why there is no one tap: an administrator, then a stale number, then away from home; each check uses the number up', async () => {
    const s = makeServer()
    const away = nonceOf(await s.issue(HOME_LAN))
    expect((await s.check(NOA, away, AWAY)).answer).toEqual({ oneTap: false, why: 'away' })
    expect((await s.check(NOA, away, HOME_LAN)).answer).toEqual({ oneTap: false, why: 'stale' })
    const admin = nonceOf(await s.issue(HOME_LAN))
    expect((await s.check(ADMIN, admin, AWAY)).answer).toEqual({ oneTap: false, why: 'admin' })
    expect((await s.check(NOA, admin, HOME_LAN)).answer).toEqual({ oneTap: false, why: 'stale' })
    const old = nonceOf(await s.issue(HOME_LAN))
    s.advance(60_000)
    expect((await s.check(NOA, old, AWAY)).answer).toEqual({ oneTap: false, why: 'stale' })
    for (const bad of ['A'.repeat(22), 'short', 42, null]) expect((await s.check(NOA, bad, HOME_LAN)).answer).toEqual({ oneTap: false, why: 'stale' })
  })

  it('needs a working token, and limits checks per person and unknown tokens per address', async () => {
    const s = makeServer({ limits: { checksPerMinute: 2, authFails: 2 } })
    expect((await s.call('/check', { nonce: 'x'.repeat(22) }, { 'x-forwarded-for': HOME_LAN })).status).toBe(401)
    expect((await s.check({ token: 'e'.repeat(32) }, 'x'.repeat(22), HOME_LAN)).status).toBe(401)
    expect((await s.check({ token: 'f'.repeat(32) }, 'x'.repeat(22), HOME_LAN)).status).toBe(429)
    expect((await s.check(NOA, 'x'.repeat(22), HOME_PUBLIC)).status).toBe(200)
    expect((await s.check(NOA, 'x'.repeat(22), HOME_PUBLIC)).status).toBe(200)
    expect((await s.check(NOA, 'x'.repeat(22), HOME_PUBLIC)).status).toBe(429)
  })
})

describe('one-tap QR: in the server', () => {
  it('is off unless QC_ONE_TAP is set; then config.json says so; QC_HOME_NAME must be a name', async () => {
    const { mkdtempSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { createApp } = await import('../app.ts')
    const { loadConfig } = await import('../config.ts')
    const env = (extra: Record<string, string>) => ({ DIST_DIR: mkdtempSync(join(tmpdir(), 'ww-qr-dist-')), JELLYFIN_URL: 'https://media.example', ...extra })
    const post = { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }
    const off = createApp(loadConfig(env({})))
    expect((await off.request('/wh-api/qc/qr', post)).status).toBe(404)
    expect(await (await off.request('/config.json')).json()).not.toHaveProperty('qcQr')
    const on = createApp(loadConfig(env({ QC_ONE_TAP: '1', QC_HOME_NAME: 'watch.invalid' })))
    // this test runs with no proxy address: nobody is at home
    expect(await (await on.request('/wh-api/qc/qr', post)).json()).toEqual({ nonce: null })
    expect(await (await on.request('/config.json')).json()).toMatchObject({ qcQr: true })
    expect(() => loadConfig(env({ QC_ONE_TAP: '1', QC_HOME_NAME: '203.0.113.20' }))).toThrow(/a name, not an address/)
    expect(loadConfig(env({ QC_ONE_TAP: '1' })).qcQr).toEqual({ jellyfinInternalUrl: 'https://media.example', homeName: null, interfaces: null })
    expect(loadConfig(env({ QC_ONE_TAP: '1', QC_HOME_INTERFACES: 'Ethernet 2, Wi-Fi' })).qcQr?.interfaces).toEqual(['Ethernet 2', 'Wi-Fi'])
  })
})
