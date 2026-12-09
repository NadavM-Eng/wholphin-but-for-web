import { readFileSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isPrivateAddress } from './qcPopup/match.ts'
import { isPlausibleSeerrKey } from './seerrAccess/keyStore.ts'
import { decodeSignupSecret } from './signup/secrets.ts'

/** Where the SPA reaches the Seerr proxy. Fixed: the SPA's default and the Vite dev proxy use the same path. */
export const SEERR_MOUNT = '/seerr-proxy'

/** Sign-up with approval and password resets (docs/spec/auth/registration-plan.md 6.10); present only with SIGNUP_ENABLED. */
export interface SignupConfig {
  /** The decoded SIGNUP_SECRET (at least 32 bytes). Never logged, never sent to a browser. */
  secret: Buffer
  /** The app's public address, for set-up links (never taken from request headers). */
  publicUrl: string
  /** Where this server asks Jellyfin who an administrator is. */
  jellyfinInternalUrl: string
}

export interface ServerConfig {
  port: number
  host: string
  /** Built SPA (vite build output). */
  distDir: string
  /** Public address of Jellyfin as browsers must reach it, no trailing slash. Unset = multi-server mode. */
  jellyfinUrl?: string
  serverName?: string
  /** Internal address of Seerr, no trailing slash. Unset = proxy disabled. */
  seerrUrl?: string
  /** Honour X-Forwarded-Proto/-Host/-For from a reverse proxy in front of this server. */
  trustProxy: boolean
  hsts: boolean
  /** Extra origins appended to the CSP connect/img/media sources. */
  extraCspOrigins: string[]
  maxBodyBytes: number
  upstreamTimeoutMs: number
  accessLog: boolean
  /** The shared data folder (DATA_DIR); required by any feature that keeps state. */
  dataDir?: string
  signup?: SignupConfig
  /** "Someone wants to sign in as you" (QC_POPUP_ENABLED); off unless set. Keeps nothing on disk. */
  qcPopup?: { jellyfinInternalUrl: string }
  /**
   * One-tap QR sign-in at home (QC_ONE_TAP); off unless set, and set only once the owner has confirmed that the home's
   * public IPv4 is its own, not shared with other customers (security review 8, addendum 3). Keeps nothing on disk.
   */
  qcQr?: { jellyfinInternalUrl: string; homeName: string | null; interfaces: string[] | null }
  /** Default settings and presets for everyone (SETTINGS_DEFAULTS_ENABLED); off unless set. Keeps DATA_DIR/settings.json. */
  settingsDefaults?: { jellyfinInternalUrl: string }
  /** Settings follow each person through their Jellyfin account (SETTINGS_SYNC_ENABLED); off unless set. Keeps nothing here. */
  settingsSync?: boolean
  /**
   * Request content without a Seerr sign-in (SEERR_SERVER_MODE; docs/spec/auth/seerr-no-sign-in-plan.md): our server
   * acts for each viewer in Seerr with the administrator's key. Off unless set.
   */
  seerrServer?: {
    jellyfinInternalUrl: string
    /** SEERR_API_KEY; wins over a key set in the admin panel. Never logged. */
    envKey: string | null
    /** The decoded SIGNUP_SECRET, to seal a key set in the admin panel; null when the server has none. */
    secret: Buffer | null
  }
}

export class ConfigError extends Error {}

function httpUrl(name: string, raw: string): URL {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    throw new ConfigError(`${name} is not a valid URL: ${raw}`)
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new ConfigError(`${name} must start with http:// or https://: ${raw}`)
  }
  return u
}

/** A host only this network reaches: an internal name (no dot, or a local suffix) or a private address. */
export function isInternalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost' || isPrivateAddress(h)) return true
  if (/^\d+(?:\.\d+){3}$/.test(h) || h.includes(':')) return false
  return !h.includes('.') || /\.(?:local|lan|internal|home\.arpa|localhost)$/.test(h)
}

function trimUrl(u: URL): string {
  return (u.origin + u.pathname).replace(/\/+$/, '')
}

function flag(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback
  return /^(1|true|yes|on)$/i.test(raw.trim())
}

function int(name: string, raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === '') return fallback
  const n = Number(raw)
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ConfigError(`${name} must be an integer between ${min} and ${max}, got: ${raw}`)
  }
  return n
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
  const jf = env.JELLYFIN_URL?.trim()
  const seerr = env.SEERR_URL?.trim()
  let seerrUrl: string | undefined
  if (seerr) {
    // The SPA appends /api/v1/... itself; a base that already ends in it would double up.
    seerrUrl = trimUrl(httpUrl('SEERR_URL', seerr)).replace(/\/api\/v1$/, '')
  }
  const distDir = resolve(env.DIST_DIR?.trim() || fileURLToPath(new URL('../dist', import.meta.url)))
  let jellyfinUrl = jf ? trimUrl(httpUrl('JELLYFIN_URL', jf)) : undefined
  if (!jellyfinUrl) {
    // A serverUrl baked into dist/config.json locks the app to that server, so the CSP must be narrowed to it too.
    try {
      const raw = JSON.parse(readFileSync(join(distDir, 'config.json'), 'utf8')) as { serverUrl?: unknown }
      if (typeof raw.serverUrl === 'string' && raw.serverUrl) jellyfinUrl = trimUrl(httpUrl('serverUrl in config.json', raw.serverUrl))
    } catch {
      // none or invalid
    }
  }
  const dataDir = env.DATA_DIR?.trim() ? resolve(env.DATA_DIR.trim()) : undefined
  if (dataDir && dataDir === resolve(distDir)) throw new ConfigError('DATA_DIR must not be the dist folder')
  let signup: SignupConfig | undefined
  if (flag(env.SIGNUP_ENABLED, false)) {
    if (!dataDir) throw new ConfigError('SIGNUP_ENABLED needs DATA_DIR (a folder for signup.json, outside dist/)')
    if (!isAbsolute(env.DATA_DIR?.trim() ?? '')) throw new ConfigError('DATA_DIR must be an absolute path')
    const rawSecret = env.SIGNUP_SECRET?.trim()
    if (!rawSecret) throw new ConfigError('SIGNUP_ENABLED needs SIGNUP_SECRET')
    let secret: Buffer
    try {
      secret = decodeSignupSecret(rawSecret)
    } catch (e) {
      throw new ConfigError((e as Error).message)
    }
    const pub = env.SIGNUP_PUBLIC_URL?.trim()
    if (!pub) throw new ConfigError('SIGNUP_ENABLED needs SIGNUP_PUBLIC_URL (the address people open the app at)')
    const internal = env.JELLYFIN_INTERNAL_URL?.trim()
    const jellyfinInternalUrl = internal ? trimUrl(httpUrl('JELLYFIN_INTERNAL_URL', internal)) : jellyfinUrl
    if (!jellyfinInternalUrl) throw new ConfigError('SIGNUP_ENABLED needs JELLYFIN_URL or JELLYFIN_INTERNAL_URL (sign-up belongs to one server)')
    signup = { secret, publicUrl: trimUrl(httpUrl('SIGNUP_PUBLIC_URL', pub)), jellyfinInternalUrl }
  }
  let qcQr: ServerConfig['qcQr']
  if (flag(env.QC_ONE_TAP, false)) {
    const internal = env.JELLYFIN_INTERNAL_URL?.trim()
    const jellyfinInternalUrl = internal ? trimUrl(httpUrl('JELLYFIN_INTERNAL_URL', internal)) : jellyfinUrl
    if (!jellyfinInternalUrl) throw new ConfigError('QC_ONE_TAP needs JELLYFIN_URL or JELLYFIN_INTERNAL_URL (one-tap sign-in belongs to one server)')
    // the site's own public name, whose address counts as home: QC_HOME_NAME, else the host of SIGNUP_PUBLIC_URL
    const named = env.QC_HOME_NAME?.trim() || (signup ? new URL(signup.publicUrl).hostname : '')
    if (named && !/^(?=.{1,253}$)[a-z0-9-]+(?:\.[a-z0-9-]+)*$/i.test(named)) throw new ConfigError(`QC_HOME_NAME must be a host name, got: ${named}`)
    if (named && /^\d+(?:\.\d+){3}$/.test(named)) throw new ConfigError('QC_HOME_NAME must be a name, not an address: the home test follows what the name resolves to')
    // QC_HOME_INTERFACES: the interface names (as the start-up log prints them) that count as home; unset, all but virtual and VPN ones
    const only = (env.QC_HOME_INTERFACES ?? '').split(',').map((n) => n.trim()).filter(Boolean)
    qcQr = { jellyfinInternalUrl, homeName: named ? named.toLowerCase() : null, interfaces: only.length ? only : null }
  }
  let seerrServer: ServerConfig['seerrServer']
  if (flag(env.SEERR_SERVER_MODE, false)) {
    if (!seerrUrl) throw new ConfigError('SEERR_SERVER_MODE needs SEERR_URL')
    // the key travels in every call: in the clear only inside this network (security review 9)
    const su = new URL(seerrUrl)
    if (su.protocol === 'http:' && !isInternalHost(su.hostname)) throw new ConfigError('SEERR_SERVER_MODE needs SEERR_URL to be https://, or an address inside this network')
    if (!dataDir) throw new ConfigError('SEERR_SERVER_MODE needs DATA_DIR (a folder for seerr-access.json, outside dist/)')
    if (!isAbsolute(env.DATA_DIR?.trim() ?? '')) throw new ConfigError('DATA_DIR must be an absolute path')
    const internal = env.JELLYFIN_INTERNAL_URL?.trim()
    const jellyfinInternalUrl = internal ? trimUrl(httpUrl('JELLYFIN_INTERNAL_URL', internal)) : jellyfinUrl
    if (!jellyfinInternalUrl) throw new ConfigError('SEERR_SERVER_MODE needs JELLYFIN_URL or JELLYFIN_INTERNAL_URL (Seerr access belongs to one server)')
    const rawKey = env.SEERR_API_KEY?.trim() || null
    // never echo the value: only that it is not a key
    if (rawKey && !isPlausibleSeerrKey(rawKey)) throw new ConfigError('SEERR_API_KEY does not look like a Seerr API key (Settings › General › API Key in Seerr)')
    let secret: Buffer | null = null
    const rawSecret = env.SIGNUP_SECRET?.trim()
    if (rawSecret) {
      try {
        secret = decodeSignupSecret(rawSecret)
      } catch (e) {
        throw new ConfigError((e as Error).message)
      }
    }
    if (!rawKey && !secret) throw new ConfigError('SEERR_SERVER_MODE needs SEERR_API_KEY, or SIGNUP_SECRET so a key set in the admin panel can be kept sealed')
    seerrServer = { jellyfinInternalUrl, envKey: rawKey, secret }
  }
  let qcPopup: ServerConfig['qcPopup']
  if (flag(env.QC_POPUP_ENABLED, false)) {
    const internal = env.JELLYFIN_INTERNAL_URL?.trim()
    const jellyfinInternalUrl = internal ? trimUrl(httpUrl('JELLYFIN_INTERNAL_URL', internal)) : jellyfinUrl
    if (!jellyfinInternalUrl) throw new ConfigError('QC_POPUP_ENABLED needs JELLYFIN_URL or JELLYFIN_INTERNAL_URL (the pop-up belongs to one server)')
    qcPopup = { jellyfinInternalUrl }
  }
  let settingsDefaults: ServerConfig['settingsDefaults']
  if (flag(env.SETTINGS_DEFAULTS_ENABLED, false)) {
    if (!dataDir) throw new ConfigError('SETTINGS_DEFAULTS_ENABLED needs DATA_DIR (a folder for settings.json, outside dist/)')
    if (!isAbsolute(env.DATA_DIR?.trim() ?? '')) throw new ConfigError('DATA_DIR must be an absolute path')
    const internal = env.JELLYFIN_INTERNAL_URL?.trim()
    const jellyfinInternalUrl = internal ? trimUrl(httpUrl('JELLYFIN_INTERNAL_URL', internal)) : jellyfinUrl
    if (!jellyfinInternalUrl) throw new ConfigError('SETTINGS_DEFAULTS_ENABLED needs JELLYFIN_URL or JELLYFIN_INTERNAL_URL (the defaults belong to one server)')
    settingsDefaults = { jellyfinInternalUrl }
  }
  return {
    port: int('PORT', env.PORT, 8080, 1, 65535),
    host: env.HOST?.trim() || '0.0.0.0',
    distDir,
    jellyfinUrl,
    serverName: env.SERVER_NAME?.trim() || undefined,
    seerrUrl,
    trustProxy: flag(env.TRUST_PROXY, true),
    hsts: flag(env.HSTS, true),
    extraCspOrigins: (env.CSP_EXTRA_ORIGINS ?? '')
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((o) => httpUrl('CSP_EXTRA_ORIGINS', o).origin),
    maxBodyBytes: int('MAX_BODY_MB', env.MAX_BODY_MB, 10, 1, 1024) * 1024 * 1024,
    upstreamTimeoutMs: int('SEERR_TIMEOUT_SECONDS', env.SEERR_TIMEOUT_SECONDS, 30, 1, 600) * 1000,
    accessLog: flag(env.ACCESS_LOG, false),
    dataDir,
    signup,
    qcPopup,
    qcQr,
    settingsDefaults,
    settingsSync: flag(env.SETTINGS_SYNC_ENABLED, false),
    seerrServer,
  }
}
