// Where the Seerr API key lives on our server: SEERR_API_KEY from the environment wins; otherwise the key an administrator set in the admin panel, sealed in DATA_DIR/seerr.json with a key of its own derived from SIGNUP_SECRET.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { openJsonStore, type JsonStore } from '../dataStore.ts'

/**
 * Design: docs/spec/auth/seerr-no-sign-in-plan.md 1; security review 9, Q3. The key is never logged, never sent to a
 * browser and never part of an error message. A sealed key that cannot be opened counts as none (no crash, no fallback).
 */

/** A Seerr API key's shape (Seerr makes base64 keys); anything else is refused before it is sent anywhere. */
export function isPlausibleSeerrKey(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9+/=_-]{16,256}$/.test(v)
}

interface SeerrKeyFile {
  sealed: string | null
  /** When and by which administrator (Jellyfin id) it was set. */
  savedAt: string | null
  savedBy: string | null
}

function revive(raw: unknown): SeerrKeyFile {
  const r = (raw ?? {}) as Partial<SeerrKeyFile>
  return {
    sealed: typeof r.sealed === 'string' ? r.sealed : null,
    savedAt: typeof r.savedAt === 'string' ? r.savedAt : null,
    savedBy: typeof r.savedBy === 'string' ? r.savedBy : null,
  }
}

export interface KeyStoreOptions {
  envKey: string | null
  /** The decoded SIGNUP_SECRET; null when the server has none (then only the environment's key can be used). */
  secret: Buffer | null
  dataDir: string
  now?: () => number
}

export function createKeyStore(opts: KeyStoreOptions) {
  const now = opts.now ?? Date.now
  const sealKey = opts.secret ? Buffer.from(hkdfSync('sha256', opts.secret, Buffer.alloc(0), 'wholphin-web seerr key v1', 32)) : null
  const store: JsonStore<SeerrKeyFile> | null = sealKey
    ? openJsonStore({ dir: opts.dataDir, name: 'seerr.json', init: () => ({ sealed: null, savedAt: null, savedBy: null }), revive })
    : null

  function seal(plain: string): string {
    const iv = randomBytes(12)
    const c = createCipheriv('aes-256-gcm', sealKey!, iv)
    const data = Buffer.concat([c.update(plain, 'utf8'), c.final()])
    return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${data.toString('base64url')}`
  }

  function unseal(sealed: string): string | null {
    try {
      const [v, iv, tag, data] = sealed.split('.')
      if (v !== 'v1' || !iv || !tag || data === undefined) return null
      const d = createDecipheriv('aes-256-gcm', sealKey!, Buffer.from(iv, 'base64url'))
      d.setAuthTag(Buffer.from(tag, 'base64url'))
      const plain = Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8')
      return isPlausibleSeerrKey(plain) ? plain : null
    } catch {
      return null
    }
  }

  // opened once per change, kept in memory only
  let opened: { sealed: string; key: string | null } | null = null

  function stored(): string | null {
    const sealed = store?.read().sealed
    if (!sealed || !sealKey) return null
    if (opened?.sealed !== sealed) opened = { sealed, key: unseal(sealed) }
    return opened.key
  }

  return {
    /** The key to use now, or null. */
    current(): string | null {
      if (opts.envKey) return opts.envKey
      return stored()
    },
    source(): 'env' | 'admin' | null {
      if (opts.envKey) return 'env'
      return stored() ? 'admin' : null
    },
    /** A key set in the panel can be kept: no environment key, and a secret to seal it with. */
    canStore(): boolean {
      return !opts.envKey && store !== null
    },
    async save(key: string, by: string): Promise<void> {
      if (!store || opts.envKey) throw new Error('Cannot store a Seerr key here')
      if (!isPlausibleSeerrKey(key)) throw new Error('Not a Seerr key')
      const sealed = seal(key)
      await store.mutate((d) => {
        d.sealed = sealed
        d.savedAt = new Date(now()).toISOString()
        d.savedBy = by
      })
    },
    async remove(): Promise<void> {
      if (!store || opts.envKey) throw new Error('Cannot remove this Seerr key here')
      await store.mutate((d) => {
        d.sealed = null
        d.savedAt = new Date(now()).toISOString()
        d.savedBy = null
      })
    },
  }
}

export type KeyStore = ReturnType<typeof createKeyStore>
