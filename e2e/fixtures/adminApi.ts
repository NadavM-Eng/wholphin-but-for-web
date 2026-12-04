// Administrator access to the throwaway Jellyfin for @admin tests: snapshots configuration sections and restores them,
// tracks the objects a test creates (`wholphin-e2e-*`) and removes them in teardown. Refuses every server but the throwaway one.
import { authHeader } from './api'
import { assertThrowaway, e2eDeviceId, testServerAdmin, testServerEnv } from './env'

/** Name prefix of every object an admin test creates; the sweep (sweep.ts) deletes leftovers by it. */
export const E2E_PREFIX = 'wholphin-e2e-'

/** Configuration sections `snapshotConfig` can save and restore. `system` is /System/Configuration; the rest are named configurations. */
export type ConfigSection = 'system' | 'encoding' | 'network' | 'livetv' | 'metadata' | 'xbmcmetadata' | 'branding'

const configPath = (s: ConfigSection) => (s === 'system' ? '/System/Configuration' : `/System/Configuration/${s}`)

type Query = Record<string, string | number | boolean | undefined>
interface Cleanup {
  label: string
  run: () => Promise<void>
}

export class AdminApi {
  readonly baseUrl: string
  readonly userId: string
  private readonly token: string
  private readonly deviceId: string
  private readonly snapshots = new Map<ConfigSection, unknown>()
  private readonly cleanups: Cleanup[] = []

  private constructor(baseUrl: string, userId: string, token: string, deviceId: string) {
    this.baseUrl = baseUrl
    this.userId = userId
    this.token = token
    this.deviceId = deviceId
  }

  /** Signs in as the throwaway server's administrator (credentials from .env.local; never logged). */
  static async signIn(deviceId = e2eDeviceId('admin-api')): Promise<AdminApi> {
    const baseUrl = assertThrowaway(testServerEnv().url)
    const admin = testServerAdmin()
    if (!admin) throw new Error('e2e admin: TESTSRV_ADMIN_USER / TESTSRV_ADMIN_PASSWORD are missing from .env.local (run `npm run ts:up`).')
    const res = await fetch(`${baseUrl}/Users/AuthenticateByName`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: authHeader(deviceId) },
      body: JSON.stringify({ Username: admin.user, Pw: admin.password }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new Error(`e2e admin: administrator sign-in failed (HTTP ${res.status})`)
    const body = (await res.json()) as { AccessToken: string; User: { Id: string } }
    return new AdminApi(baseUrl, body.User.Id, body.AccessToken, deviceId)
  }

  async request<T = unknown>(method: 'GET' | 'POST' | 'DELETE', path: string, opts: { query?: Query; body?: unknown } = {}): Promise<T> {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) q.set(k, String(v))
    const res = await fetch(`${this.baseUrl}${path}${q.size ? `?${q}` : ''}`, {
      method,
      headers: {
        Authorization: authHeader(this.deviceId, this.token),
        Accept: 'application/json',
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : null),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new Error(`e2e admin: ${method} ${path} -> HTTP ${res.status}`)
    return ((res.headers.get('content-type') ?? '').includes('json') ? await res.json() : null) as T
  }

  /** A fresh name for a test object: `wholphin-e2e-<what>-<random>`. */
  name(what: string): string {
    return `${E2E_PREFIX}${what}-${Math.random().toString(36).slice(2, 8)}`
  }

  // ---- configuration --------------------------------------------------------------------------

  /** Saves the section as it is now (once per test) and puts it back in teardown, even when the test failed. */
  async snapshotConfig(section: ConfigSection): Promise<unknown> {
    if (this.snapshots.has(section)) return this.snapshots.get(section)
    const value = await this.request('GET', configPath(section))
    this.snapshots.set(section, value)
    return value
  }

  // ---- tracked objects ------------------------------------------------------------------------

  /** Registers a clean-up step to run (last registered first) in teardown. */
  track(label: string, run: () => Promise<void>): void {
    this.cleanups.push({ label, run })
  }

  /** Creates a user named `wholphin-e2e-<what>-…` with a throwaway password and removes it in teardown. */
  async createUser(what: string): Promise<{ id: string; name: string }> {
    const name = this.name(what)
    const created = await this.request<{ Id: string }>('POST', '/Users/New', { body: { Name: name, Password: `Pw-${Math.random().toString(36).slice(2)}-Aa1` } })
    this.track(`user ${name}`, async () => void (await this.request('DELETE', `/Users/${created.Id}`)))
    return { id: created.Id, name }
  }

  /** Creates an empty virtual folder (no paths, no scan) named `wholphin-e2e-<what>-…`; removed in teardown. */
  async createLibrary(what: string, collectionType: string = 'movies'): Promise<{ name: string }> {
    const name = this.name(what)
    await this.request('POST', '/Library/VirtualFolders', {
      query: { name, collectionType, refreshLibrary: false },
      body: { LibraryOptions: { PathInfos: [], EnableRealtimeMonitor: false } },
    })
    this.track(`library ${name}`, async () => void (await this.request('DELETE', '/Library/VirtualFolders', { query: { name, refreshLibrary: false } })))
    return { name }
  }

  /** Creates an API key for an app named `wholphin-e2e-<what>-…`; revoked in teardown. Returns the app name. */
  async createApiKey(what: string): Promise<{ app: string }> {
    const app = this.name(what)
    await this.request('POST', '/Auth/Keys', { query: { app } })
    this.track(`api key ${app}`, async () => {
      const list = await this.request<{ Items?: { AccessToken: string; AppName: string }[] }>('GET', '/Auth/Keys')
      for (const k of list.Items ?? []) if (k.AppName === app) await this.request('DELETE', `/Auth/Keys/${k.AccessToken}`)
    })
    return { app }
  }

  /** Runs every clean-up step and restores every snapshot. A failing step does not stop the others; failures are thrown together at the end. */
  async restoreAll(): Promise<void> {
    const failures: string[] = []
    for (const c of this.cleanups.splice(0).reverse()) {
      try {
        await c.run()
      } catch (e) {
        failures.push(`${c.label}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    for (const [section, value] of [...this.snapshots]) {
      try {
        await this.request('POST', configPath(section), { body: value })
      } catch (e) {
        failures.push(`restore ${section}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    this.snapshots.clear()
    if (failures.length) throw new Error(`e2e admin: clean-up left things behind (the sweep removes wholphin-e2e-* objects on the next run):\n${failures.join('\n')}`)
  }

  async dispose(): Promise<void> {
    await fetch(`${this.baseUrl}/Sessions/Logout`, { method: 'POST', headers: { Authorization: authHeader(this.deviceId, this.token) } }).catch(() => undefined)
  }
}
