// The Seerr connection check (admin side): does the key work, as whom, is Seerr's Jellyfin sign-in on, is its CSRF protection off, and does Seerr really act as the account we name; the answer the admin panel shows and the viewer routes obey.
import type { SeerrConnection, SeerrConnectionState, SeerrKeyTest } from '../../src/api/seerrAccess/types.ts'
import type { KeyStore } from './keyStore.ts'
import { ownerActor } from './ownerActor.ts'
import { SeerrUnavailable, type SeerrClient } from './seerrClient.ts'
import type { UserDirectory } from './userDirectory.ts'
import { viewerActor } from './viewerActor.ts'

/** Design: docs/spec/auth/seerr-no-sign-in-plan.md 1 and 4b; security review 9, S2 and S3. */

export interface ConnectionOptions {
  client: SeerrClient
  keys: KeyStore
  directory: UserDirectory
  /** SEERR_URL, shown read-only to administrators. */
  address: string
  now?: () => number
  /** How long a check holds before the next viewer call checks again. */
  staleMs?: number
}

type Raw = { state: SeerrConnectionState; seerrVersion: string | null; keyUser: string | null }

const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

export function createConnection(opts: ConnectionOptions) {
  const now = opts.now ?? Date.now
  const staleMs = opts.staleMs ?? 5 * 60_000
  const owner = ownerActor()
  let last: SeerrConnection | null = null
  let lastAt = -Infinity
  let inFlight: Promise<SeerrConnection> | null = null

  /** The key answers as Seerr's owner (user 1), with Seerr's version. `key`: a key to test instead of the stored one. */
  async function keyCheck(key?: string): Promise<Raw> {
    try {
      const me = await opts.client.call(owner, '/auth/me', { key })
      if (me.status === 401 || me.status === 403) return { state: 'bad_key', seerrVersion: null, keyUser: null }
      if (me.status !== 200) return { state: 'unreachable', seerrVersion: null, keyUser: null }
      const m = obj(me.data)
      // the key with X-Api-User 1 must be the owner; anything else means Seerr did not act as named
      if (m.id !== 1) return { state: 'unsafe', seerrVersion: null, keyUser: null }
      const status = await opts.client.call(owner, '/status', { key })
      return { state: 'ok', seerrVersion: str(obj(status.data).version), keyUser: str(m.displayName) ?? str(m.username) }
    } catch (e) {
      if (e instanceof SeerrUnavailable && e.reason === 'no_key') return { state: 'not_configured', seerrVersion: null, keyUser: null }
      if (e instanceof SeerrUnavailable) return { state: 'unreachable', seerrVersion: null, keyUser: null }
      throw e
    }
  }

  async function fullCheck(): Promise<SeerrConnection> {
    const base = { address: opts.address, source: opts.keys.source() }
    if (!opts.keys.current()) {
      return { ...base, configured: false, source: null, state: 'not_configured', checkedAt: null, seerrVersion: null, keyUser: null, seerrUsers: null, duplicateLinks: null }
    }
    const raw = await keyCheck()
    let state = raw.state
    if (state === 'ok') {
      try {
        // S2: Seerr's own "Enable Jellyfin sign-in"
        const pub = obj((await opts.client.call(owner, '/settings/public')).data)
        // the people we act for and the accounts they are matched to, read now
        await opts.directory.refresh(true)
        // S3: Seerr must act as the account we name, not as its owner
        const probe = opts.directory.probe()
        if (probe) {
          const me = await opts.client.call(viewerActor(probe), '/auth/me')
          if (me.status !== 200 || obj(me.data).id !== probe.seerrUserId) state = 'unsafe'
        }
        if (state === 'ok' && pub.mediaServerLogin !== true) state = 'jellyfin_login_off'
        if (state === 'ok') {
          const net = await opts.client.call(owner, '/settings/network')
          if (net.status === 200 && obj(net.data).csrfProtection === true) state = 'csrf_on'
        }
      } catch (e) {
        if (!(e instanceof SeerrUnavailable)) throw e
        state = 'unreachable'
      }
    }
    const stats = opts.directory.stats()
    return {
      ...base,
      configured: true,
      state,
      checkedAt: new Date(now()).toISOString(),
      seerrVersion: raw.seerrVersion,
      keyUser: raw.keyUser,
      seerrUsers: stats.loaded ? stats.users : null,
      duplicateLinks: stats.loaded ? stats.duplicateLinks : null,
    }
  }

  /** The connection, checked again when `force` or older than a few minutes; one check at a time. */
  async function current(force = false): Promise<SeerrConnection> {
    if (inFlight) return inFlight
    if (!force && last && now() - lastAt < staleMs) return last
    inFlight = (async () => {
      try {
        const c = await fullCheck()
        last = c
        lastAt = now()
        return c
      } finally {
        inFlight = null
      }
    })()
    return inFlight
  }

  return {
    current,
    /** A key typed in the admin panel: does it work as Seerr's owner? Nothing is kept. */
    async test(key: string): Promise<SeerrKeyTest> {
      const r = await keyCheck(key)
      return { ok: r.state === 'ok', state: r.state, seerrVersion: r.seerrVersion }
    },
    /** After the key changed: the next call checks again. */
    invalidate() {
      last = null
      lastAt = -Infinity
    },
  }
}

export type SeerrConnectionCheck = ReturnType<typeof createConnection>
