// @vitest-environment node
// Tests of /wh-api/settings over HTTP: who may read the defaults, who may change the catalog, checks on keys and values, caps, cross-site refusal, what reaches the disk, and the server's wiring.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Catalog } from '../../src/api/settingsCatalog/types.ts'
import { createAdminCheck } from '../adminCheck.ts'
import { createApp } from '../app.ts'
import { ConfigError, loadConfig } from '../config.ts'
import { openJsonStore } from '../dataStore.ts'
import { createUserCheck } from '../qcPopup/userCheck.ts'
import { CATALOG_MAX_BYTES, initCatalog, reviveCatalog } from './catalog.ts'
import { createSettingsRoutes, type SettingsRouteDeps } from './routes.ts'

const ADMIN_TOKEN = 'a'.repeat(32)
const USER_TOKEN = 'b'.repeat(32)
const DISABLED_TOKEN = 'f'.repeat(32)
const ADMIN_ID = '0123456789abcdef0123456789abcdef'
const HOST = 'app.example'

const fakeJellyfin = (async (_u: string | URL | Request, init?: RequestInit) => {
  const auth = new Headers(init?.headers).get('authorization') ?? ''
  if (auth === `MediaBrowser Token="${ADMIN_TOKEN}"`) return Response.json({ Id: ADMIN_ID, Name: 'Admin', Policy: { IsAdministrator: true } })
  if (auth === `MediaBrowser Token="${USER_TOKEN}"`) return Response.json({ Id: 'c'.repeat(32), Name: 'Viewer', Policy: { IsAdministrator: false } })
  if (auth === `MediaBrowser Token="${DISABLED_TOKEN}"`) return Response.json({ Id: 'e'.repeat(32), Name: 'Gone', Policy: { IsAdministrator: true, IsDisabled: true } })
  return new Response('', { status: 401 })
}) as typeof fetch

const header = (token: string) => ({ authorization: `MediaBrowser Client="Wholphin Web", Device="Edge", DeviceId="d1", Version="1", Token="${token}"` })
const admin = header(ADMIN_TOKEN)
const user = header(USER_TOKEN)

function makeServer(opts: { dir?: string; limits?: SettingsRouteDeps['limits'] } = {}) {
  const dir = opts.dir ?? mkdtempSync(join(tmpdir(), 'ww-settings-'))
  let t = 1_000_000
  const store = openJsonStore<Catalog>({ dir, name: 'settings.json', init: () => initCatalog(t), revive: reviveCatalog })
  const lines: string[] = []
  const app = createSettingsRoutes({
    cfg: { trustProxy: true },
    store,
    checkAdmin: createAdminCheck({ jellyfinUrl: 'http://jf.internal', fetchImpl: fakeJellyfin }),
    checkUser: createUserCheck({ jellyfinUrl: 'http://jf.internal', fetchImpl: fakeJellyfin }),
    now: () => (t += 1000),
    log: (l) => lines.push(l),
    limits: opts.limits,
  })
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const h: Record<string, string> = { host: HOST, ...headers }
    if (body !== undefined && !('content-type' in h)) h['content-type'] = 'application/json'
    const res = await app.request(path, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) })
    const text = await res.text()
    return { status: res.status, headers: res.headers, json: text ? (JSON.parse(text) as Record<string, unknown>) : null }
  }
  const onDisk = () => (JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')) as { data: Catalog }).data
  return { call, dir, lines, onDisk }
}

describe('/wh-api/settings: reading the defaults', () => {
  it('needs a signed-in Jellyfin user; answers only the defaults, no presets', async () => {
    const s = makeServer()
    expect((await s.call('GET', '/defaults')).status).toBe(401)
    expect((await s.call('GET', '/defaults', undefined, header('x'.repeat(32)))).status).toBe(401)
    expect((await s.call('GET', '/defaults', undefined, header(DISABLED_TOKEN))).status).toBe(403)
    const r = await s.call('GET', '/defaults', undefined, user)
    expect(r.status).toBe(200)
    expect(r.headers.get('cache-control')).toBe('no-store')
    expect(Object.keys(r.json!).sort()).toEqual(['defaults', 'updatedAt'])
  })

  it('counts unknown tokens per address, and reads per address (security review, Q1)', async () => {
    const s = makeServer({ limits: { authFails: 2, readAddress: 3 } })
    const from = (ip: string) => ({ 'x-forwarded-for': ip })
    expect((await s.call('GET', '/defaults', undefined, { ...header('x'.repeat(32)), ...from('203.0.113.7') })).status).toBe(401)
    expect((await s.call('GET', '/defaults', undefined, { ...header('y'.repeat(32)), ...from('203.0.113.7') })).status).toBe(401)
    // a good token from that address waits too
    expect((await s.call('GET', '/defaults', undefined, { ...user, ...from('203.0.113.7') })).status).toBe(429)
    // another address is not affected; it has its own read limit
    for (let i = 0; i < 3; i++) expect((await s.call('GET', '/defaults', undefined, { ...user, ...from('198.51.100.1') })).status).toBe(200)
    expect((await s.call('GET', '/defaults', undefined, { ...user, ...from('198.51.100.1') })).status).toBe(429)
  })

  it('keeps who changed a default for administrators, not for viewers (C4)', async () => {
    const s = makeServer()
    await s.call('PUT', '/admin/defaults/themeColors', { value: 'BLUE' }, admin)
    expect(s.onDisk().defaults.themeColors.by).toBe(ADMIN_ID)
    const cat = await s.call('GET', '/admin/catalog', undefined, admin)
    expect((cat.json!.defaults as Record<string, { by?: string }>).themeColors.by).toBe(ADMIN_ID)
    const viewer = await s.call('GET', '/defaults', undefined, user)
    expect((viewer.json!.defaults as Record<string, object>).themeColors).toEqual({ v: 'BLUE', at: expect.any(Number), everyone: false })
    await s.call('PUT', '/admin/presets/big', { name: 'Big', prefs: {} }, admin)
    expect(s.onDisk().presets.find((p) => p.id === 'big')?.updatedBy).toBe(ADMIN_ID)
  })

  it('is limited per person', async () => {
    const s = makeServer({ limits: { read: 2 } })
    await s.call('GET', '/defaults', undefined, user)
    await s.call('GET', '/defaults', undefined, user)
    const r = await s.call('GET', '/defaults', undefined, user)
    expect(r.status).toBe(429)
    expect(r.headers.get('retry-after')).toBeTruthy()
  })
})

describe('/wh-api/settings: the administrator', () => {
  it('only an administrator who is not disabled reaches the catalog', async () => {
    const s = makeServer()
    expect((await s.call('GET', '/admin/catalog')).status).toBe(401)
    expect((await s.call('GET', '/admin/catalog', undefined, user)).status).toBe(403)
    expect((await s.call('GET', '/admin/catalog', undefined, header(DISABLED_TOKEN))).status).toBe(403)
    expect((await s.call('PUT', '/admin/defaults/themeColors', { value: 'RED' }, user)).status).toBe(403)
    const r = await s.call('GET', '/admin/catalog', undefined, admin)
    expect(r.status).toBe(200)
    // a new catalog starts with the owner's one preset
    expect((r.json!.presets as Array<{ id: string }>).map((p) => p.id)).toEqual(['hebrew'])
  })

  it('sets a default; people read it; it reaches the disk; the log names the key and who, not the value', async () => {
    const s = makeServer()
    const put = await s.call('PUT', '/admin/defaults/themeColors', { value: 'GREEN', everyone: true }, admin)
    expect(put.status).toBe(200)
    const got = await s.call('GET', '/defaults', undefined, user)
    expect((got.json!.defaults as Record<string, unknown>).themeColors).toMatchObject({ v: 'GREEN', everyone: true })
    expect(s.onDisk().defaults.themeColors).toMatchObject({ v: 'GREEN', everyone: true })
    expect(s.lines.at(-1)).toBe(`settings: default themeColors set for everyone by ${ADMIN_ID}`)
    expect(s.lines.join('\n')).not.toContain('GREEN')
    const del = await s.call('DELETE', '/admin/defaults/themeColors', undefined, admin)
    expect(del.status).toBe(200)
    expect(s.onDisk().defaults).toEqual({})
    expect((await s.call('DELETE', '/admin/defaults/themeColors', undefined, admin)).status).toBe(404)
    expect((await s.call('DELETE', '/admin/defaults/constructor', undefined, admin)).status).toBe(404)
  })

  it('refuses device-only keys, unknown keys and wrong values', async () => {
    const s = makeServer()
    for (const [key, value] of [
      ['maxBitrate', 1000],
      ['nope', 1],
      ['__proto__', {}],
      ['themeColors', 'PINK'],
      ['skipForward', '30'],
      ['userInterfaceLanguage', '<b>'],
    ] as const) {
      const r = await s.call('PUT', `/admin/defaults/${encodeURIComponent(key)}`, { value }, admin)
      expect(r.status, key).toBe(400)
      expect(r.json!.code).toBe('invalid')
    }
    expect((await s.call('PUT', '/admin/defaults/themeColors', { value: 'RED', everyone: 'yes' }, admin)).status).toBe(400)
    // nothing refused was written
    expect((await s.call('GET', '/defaults', undefined, user)).json!.defaults).toEqual({})
  })

  it('saves and removes presets; refuses unknown parts instead of dropping them', async () => {
    const s = makeServer()
    const ok = await s.call('PUT', '/admin/presets/big-subs', { name: 'Big subtitles', prefs: { subFontSize: 40 }, jellyfin: { SubtitleMode: 'Always' } }, admin)
    expect(ok.status).toBe(200)
    expect(s.onDisk().presets.map((p) => p.id)).toEqual(['hebrew', 'big-subs'])
    expect((await s.call('PUT', '/admin/presets/x', { name: 'X', prefs: { maxBitrate: 1 } }, admin)).status).toBe(400)
    expect((await s.call('PUT', '/admin/presets/x', { name: 'X', prefs: {}, jellyfin: { Policy: { IsAdministrator: true } } }, admin)).status).toBe(400)
    expect((await s.call('PUT', '/admin/presets/x', { name: 'X', prefs: {}, jellyfin: { SubtitleLanguagePreference: 'Hebrew' } }, admin)).status).toBe(400)
    expect((await s.call('PUT', '/admin/presets/Bad%20Id', { name: 'X', prefs: {} }, admin)).status).toBe(400)
    expect((await s.call('PUT', '/admin/presets/x', { name: 'a\nb', prefs: {} }, admin)).status).toBe(400)
    // names: at most 40 characters, no direction controls (C3)
    expect((await s.call('PUT', '/admin/presets/x', { name: 'x'.repeat(41), prefs: {} }, admin)).status).toBe(400)
    expect((await s.call('PUT', '/admin/presets/x', { name: 'abc‮fed', prefs: {} }, admin)).status).toBe(400)
    expect((await s.call('PUT', '/admin/presets/x', { name: 'צופים בעברית', prefs: {} }, admin)).status).toBe(200)
    expect((await s.call('DELETE', '/admin/presets/x', undefined, admin)).status).toBe(200)
    expect((await s.call('DELETE', '/admin/presets/big-subs', undefined, admin)).status).toBe(200)
    expect((await s.call('DELETE', '/admin/presets/big-subs', undefined, admin)).status).toBe(404)
  })

  it('caps the number of presets and the request size', async () => {
    const s = makeServer()
    for (let i = 1; i < 20; i++) expect((await s.call('PUT', `/admin/presets/p${i}`, { name: `P${i}`, prefs: {} }, admin)).status).toBe(200)
    const over = await s.call('PUT', '/admin/presets/p20', { name: 'P20', prefs: {} }, admin)
    expect(over.status).toBe(413)
    const big = await s.call('PUT', '/admin/presets/p1', { name: 'P1', prefs: {}, pad: 'x'.repeat(20_000) }, admin)
    expect(big.status).toBe(413)
    expect(CATALOG_MAX_BYTES).toBe(65536)
  })

  it('refuses writes from other sites and writes that are not JSON', async () => {
    const s = makeServer()
    expect((await s.call('PUT', '/admin/defaults/themeColors', { value: 'RED' }, { ...admin, origin: 'https://evil.example' })).status).toBe(403)
    expect((await s.call('PUT', '/admin/defaults/themeColors', 'value=RED', { ...admin, 'content-type': 'text/plain' })).status).toBe(400)
    expect((await s.call('PUT', '/admin/defaults/themeColors', { value: 'RED' }, { ...admin, origin: `https://${HOST}` })).status).toBe(200)
  })

  it('a broken entry in the file is dropped at start-up, not the whole catalog', () => {
    const c = reviveCatalog({
      defaults: { themeColors: { v: 'RED', at: 5, everyone: true }, maxBitrate: { v: 1, at: 5 }, showClock: { v: 'no', at: 5 } },
      presets: [{ id: 'hebrew', name: 'Hebrew viewers', prefs: { themeColors: 'RED', decodeAv1: true }, jellyfin: { SubtitleMode: 'Bad' } }, { id: 'Bad Id', name: 'x', prefs: {} }],
      updatedAt: 5,
    })
    expect(c.defaults).toEqual({ themeColors: { v: 'RED', at: 5, everyone: true } })
    expect(c.presets).toEqual([{ id: 'hebrew', name: 'Hebrew viewers', prefs: { themeColors: 'RED' }, jellyfin: {}, updatedAt: 1 }])
  })
})

describe('server wiring', () => {
  const base = { JELLYFIN_URL: 'http://jf.example', DIST_DIR: mkdtempSync(join(tmpdir(), 'ww-dist-')) }

  it('is off unless SETTINGS_DEFAULTS_ENABLED; needs an absolute DATA_DIR', () => {
    expect(loadConfig(base).settingsDefaults).toBeUndefined()
    expect(() => loadConfig({ ...base, SETTINGS_DEFAULTS_ENABLED: '1' })).toThrow(ConfigError)
    const dir = mkdtempSync(join(tmpdir(), 'ww-data-'))
    expect(loadConfig({ ...base, SETTINGS_DEFAULTS_ENABLED: '1', DATA_DIR: dir }).settingsDefaults).toEqual({ jellyfinInternalUrl: 'http://jf.example' })
  })

  it('settings follow the person only with SETTINGS_SYNC_ENABLED, published in /config.json', async () => {
    expect(loadConfig(base).settingsSync).toBe(false)
    expect(await (await createApp(loadConfig(base)).request('/config.json', { headers: { host: HOST } })).json()).not.toHaveProperty('settingsSync')
    const on = createApp(loadConfig({ ...base, SETTINGS_SYNC_ENABLED: '1' }))
    expect(await (await on.request('/config.json', { headers: { host: HOST } })).json()).toMatchObject({ settingsSync: true })
  })

  it('mounts the routes and tells the app through /config.json', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ww-data-'))
    const off = createApp(loadConfig(base))
    expect((await off.request('/wh-api/settings/defaults', { headers: { host: HOST } })).status).toBe(404)
    expect(await (await off.request('/config.json', { headers: { host: HOST } })).json()).not.toHaveProperty('settingsDefaults')
    const on = createApp(loadConfig({ ...base, SETTINGS_DEFAULTS_ENABLED: '1', DATA_DIR: dir }))
    expect((await on.request('/wh-api/settings/defaults', { headers: { host: HOST } })).status).toBe(401)
    expect(await (await on.request('/config.json', { headers: { host: HOST } })).json()).toMatchObject({ settingsDefaults: true })
  })
})
