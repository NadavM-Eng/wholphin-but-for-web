// @vitest-environment node
// Tests of the sign-up server's parts: secrets (sealing, tamper detection), the data-folder store, the rate limiter, the administrator check against a fake Jellyfin, and the configuration keys.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createAdminCheck, tokenFromAuthorization } from '../adminCheck.ts'
import { ConfigError, loadConfig } from '../config.ts'
import { openJsonStore, StoreConflictError } from '../dataStore.ts'
import { createRateLimiter, limitKey } from './rateLimit.ts'
import { createSignupSecrets, decodeSignupSecret } from './secrets.ts'

const SECRET = Buffer.alloc(32, 7)
const OTHER = Buffer.alloc(32, 9)

describe('signup secrets', () => {
  it('seals and opens, and refuses a changed text or another secret', () => {
    const s = createSignupSecrets(SECRET)
    const sealed = s.seal('one-time-password-123')
    expect(sealed).not.toContain('one-time')
    expect(s.seal('same')).not.toBe(s.seal('same'))
    expect(s.unseal(sealed)).toBe('one-time-password-123')
    const parts = sealed.split('.')
    const flipped = parts[3].startsWith('A') ? `B${parts[3].slice(1)}` : `A${parts[3].slice(1)}`
    expect(() => s.unseal([...parts.slice(0, 3), flipped].join('.'))).toThrow()
    expect(() => createSignupSecrets(OTHER).unseal(sealed)).toThrow()
  })

  it('hashes tickets and emails steadily, and needs 32 bytes of secret', () => {
    const s = createSignupSecrets(SECRET)
    expect(s.ticketKey('t'.repeat(43))).toBe(s.ticketKey('t'.repeat(43)))
    expect(s.ticketKey('t'.repeat(43))).toMatch(/^[0-9a-f]{64}$/)
    expect(s.emailKey('a@example.com')).not.toBe(createSignupSecrets(OTHER).emailKey('a@example.com'))
    expect(() => decodeSignupSecret(Buffer.alloc(16).toString('base64'))).toThrow(/32/)
    expect(decodeSignupSecret(SECRET.toString('base64url'))).toEqual(SECRET)
  })
})

describe('data-folder store', () => {
  const dir = () => mkdtempSync(join(tmpdir(), 'ww-store-'))

  it('writes only when something changed, with a version, and reads it back', async () => {
    const d = dir()
    const a = openJsonStore({ dir: d, name: 'x.json', init: () => ({ n: 0 }) })
    await a.mutate(() => 1)
    expect(a.version()).toBe(0)
    await a.mutate((v) => {
      v.n = 5
    })
    expect(JSON.parse(readFileSync(join(d, 'x.json'), 'utf8'))).toEqual({ version: 1, data: { n: 5 } })
    const b = openJsonStore({ dir: d, name: 'x.json', init: () => ({ n: 0 }) })
    expect(b.read()).toEqual({ n: 5 })
    expect(b.version()).toBe(1)
  })

  it('puts the data back in place when the change throws', async () => {
    const a = openJsonStore({ dir: dir(), name: 'x.json', init: () => ({ n: 1, list: [1] }) })
    const held = a.read()
    await expect(
      a.mutate((v) => {
        v.n = 2
        v.list.push(2)
        throw new Error('no')
      }),
    ).rejects.toThrow('no')
    expect(held).toEqual({ n: 1, list: [1] })
    expect(a.read()).toBe(held)
  })

  it('refuses to overwrite a file another process changed, and runs changes one at a time', async () => {
    const d = dir()
    const a = openJsonStore({ dir: d, name: 'x.json', init: () => ({ n: 0 }) })
    await a.mutate((v) => {
      v.n = 1
    })
    writeFileSync(join(d, 'x.json'), JSON.stringify({ version: 9, data: { n: 9 } }))
    await expect(a.mutate((v) => void (v.n = 2))).rejects.toBeInstanceOf(StoreConflictError)
    expect(a.read()).toEqual({ n: 1 })

    const b = openJsonStore({ dir: dir(), name: 'y.json', init: () => ({ order: [] as number[] }) })
    await Promise.all([1, 2, 3].map((i) => b.mutate((v) => void v.order.push(i))))
    expect(b.read().order).toEqual([1, 2, 3])
  })
})

describe('rate limiter', () => {
  it('counts per key and window, and says how long to wait', () => {
    let t = 0
    const l = createRateLimiter([{ limit: 2, windowMs: 60_000 }], () => t)
    expect(l.hit('a').ok).toBe(true)
    expect(l.hit('a').ok).toBe(true)
    expect(l.hit('a')).toEqual({ ok: false, retryAfterS: 60 })
    expect(l.hit('b').ok).toBe(true)
    t = 30_000
    expect(l.hit('a')).toEqual({ ok: false, retryAfterS: 30 })
    t = 60_000
    expect(l.hit('a').ok).toBe(true)
  })
})

describe('limit keys (security review F4)', () => {
  it('keeps IPv4 as it is and unwraps an IPv4-mapped address', () => {
    expect(limitKey('203.0.113.9')).toBe('203.0.113.9')
    expect(limitKey('::ffff:192.0.2.1')).toBe('192.0.2.1')
  })

  it('groups an IPv6 address by its /64, however it is written', () => {
    const key = '2001:db8:1:2::/64'
    expect(limitKey('2001:db8:1:2:aaaa::1')).toBe(key)
    expect(limitKey('2001:0DB8:0001:0002:bbbb:cccc:dddd:eeee')).toBe(key)
    expect(limitKey('[2001:db8:1:2::9]')).toBe(key)
    expect(limitKey('2001:db8::1')).toBe('2001:db8:0:0::/64')
    expect(limitKey('fe80::1%eth0')).toBe('fe80:0:0:0::/64')
    expect(limitKey('2001:db8:1:3::1')).not.toBe(key)
  })

  it('looks without counting', () => {
    const l = createRateLimiter([{ limit: 1, windowMs: 60_000 }], () => 0)
    expect(l.blocked('a').ok).toBe(true)
    expect(l.blocked('a').ok).toBe(true)
    expect(l.hit('a').ok).toBe(true)
    expect(l.blocked('a').ok).toBe(false)
  })
})

describe('administrator check (fake Jellyfin)', () => {
  const ADMIN = 'a'.repeat(32)
  const USER = 'b'.repeat(32)
  const ID = '0123456789abcdef0123456789abcdef'

  function fake(kind: 'admin' | 'user' | 'expired' | 'down' | 'disabled') {
    const seen: string[] = []
    const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
      seen.push(new Headers(init?.headers).get('authorization') ?? '')
      if (kind === 'down') throw new Error('ECONNREFUSED')
      if (kind === 'expired') return new Response('', { status: 401 })
      const policy = { IsAdministrator: kind !== 'user', IsDisabled: kind === 'disabled' }
      return Response.json({ Id: '01234567-89ab-cdef-0123-456789abcdef', Policy: policy })
    }) as typeof fetch
    return { seen, fetchImpl }
  }
  const header = (token: string) => `MediaBrowser Client="Wholphin Web", Device="Edge", DeviceId="dev-123", Version="1.0", Token="${token}"`

  it('reads only the token from the app header', () => {
    expect(tokenFromAuthorization(header(ADMIN))).toBe(ADMIN)
    expect(tokenFromAuthorization('Bearer abc')).toBeNull()
    expect(tokenFromAuthorization('MediaBrowser Client="x"')).toBeNull()
    expect(tokenFromAuthorization('MediaBrowser Token="short"')).toBeNull()
  })

  it('forwards the token alone, passes administrators and caches the yes', async () => {
    const { seen, fetchImpl } = fake('admin')
    let t = 0
    const check = createAdminCheck({ jellyfinUrl: 'http://jf.internal/', fetchImpl, now: () => t })
    expect(await check(header(ADMIN))).toEqual({ ok: true, userId: ID })
    expect(seen).toEqual([`MediaBrowser Token="${ADMIN}"`])
    t = 59_000
    await check(header(ADMIN))
    expect(seen).toHaveLength(1)
    t = 61_000
    await check(header(ADMIN))
    expect(seen).toHaveLength(2)
  })

  it('refuses people who are not administrators (never cached), expired tokens and a missing header; Jellyfin down is unavailable', async () => {
    const user = fake('user')
    const check = createAdminCheck({ jellyfinUrl: 'http://jf.internal', fetchImpl: user.fetchImpl })
    expect(await check(header(USER))).toEqual({ ok: false, reason: 'forbidden' })
    await check(header(USER))
    expect(user.seen).toHaveLength(2)
    expect(await createAdminCheck({ jellyfinUrl: 'http://x', fetchImpl: fake('expired').fetchImpl })(header(USER))).toEqual({ ok: false, reason: 'unauthorized' })
    expect(await createAdminCheck({ jellyfinUrl: 'http://x', fetchImpl: fake('disabled').fetchImpl })(header(ADMIN))).toEqual({ ok: false, reason: 'forbidden' })
    expect(await createAdminCheck({ jellyfinUrl: 'http://x', fetchImpl: fake('down').fetchImpl })(header(ADMIN))).toEqual({ ok: false, reason: 'unavailable' })
    expect(await check(undefined)).toEqual({ ok: false, reason: 'unauthorized' })
  })
})

describe('configuration keys', () => {
  const base = { DIST_DIR: tmpdir(), JELLYFIN_URL: 'https://media.example' }
  const secret = SECRET.toString('base64')

  it('leaves sign-up off by default', () => {
    expect(loadConfig(base).signup).toBeUndefined()
  })

  it('needs a data folder, a secret, a public address and a Jellyfin when sign-up is on', () => {
    const on = { ...base, SIGNUP_ENABLED: 'true' }
    const dataDir = join(tmpdir(), 'ww-data')
    expect(() => loadConfig(on)).toThrow(ConfigError)
    expect(() => loadConfig({ ...on, DATA_DIR: dataDir })).toThrow(/SIGNUP_SECRET/)
    expect(() => loadConfig({ ...on, DATA_DIR: dataDir, SIGNUP_SECRET: 'c2hvcnQ=' })).toThrow(/32/)
    expect(() => loadConfig({ ...on, DATA_DIR: dataDir, SIGNUP_SECRET: secret })).toThrow(/SIGNUP_PUBLIC_URL/)
    expect(() => loadConfig({ ...on, JELLYFIN_URL: '', DATA_DIR: dataDir, SIGNUP_SECRET: secret, SIGNUP_PUBLIC_URL: 'https://app.example' })).toThrow(/JELLYFIN/)
    const cfg = loadConfig({ ...on, DATA_DIR: dataDir, SIGNUP_SECRET: secret, SIGNUP_PUBLIC_URL: 'https://app.example/', JELLYFIN_INTERNAL_URL: 'http://127.0.0.1:8096' })
    expect(cfg.signup).toMatchObject({ publicUrl: 'https://app.example', jellyfinInternalUrl: 'http://127.0.0.1:8096' })
    expect(cfg.dataDir).toBe(dataDir)
  })
})
