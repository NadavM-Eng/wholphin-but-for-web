// HTTP client for our server's settings routes (/wh-api/settings): the defaults any signed-in person reads, and the administrator's catalog of defaults and presets.
import type { Catalog, DefaultsAnswer, Preset } from './types'
import { SETTINGS_MOUNT } from './types'

export class SettingsApiError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export interface SettingsApiOptions {
  /** The app's Jellyfin authorization header, read at call time; null when signed out. Our server uses only its token. */
  authorization: () => string | null
  base?: string
  fetchImpl?: typeof fetch
}

export interface SettingsApi {
  defaults(signal?: AbortSignal): Promise<DefaultsAnswer>
  catalog(): Promise<Catalog>
  /** `everyone`: also over choices people made before now; otherwise only for people who never chose. */
  putDefault(key: string, value: unknown, everyone: boolean): Promise<Catalog>
  removeDefault(key: string): Promise<Catalog>
  putPreset(preset: Pick<Preset, 'id' | 'name' | 'prefs' | 'jellyfin'>): Promise<Catalog>
  removePreset(id: string): Promise<Catalog>
}

export function createSettingsApi(opts: SettingsApiOptions): SettingsApi {
  const base = (opts.base ?? SETTINGS_MOUNT).replace(/\/+$/, '')
  const doFetch = opts.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init))

  async function request<T>(method: 'GET' | 'PUT' | 'DELETE', path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const auth = opts.authorization()
    if (!auth) throw new SettingsApiError(401, 'unauthorized', 'Not signed in')
    const headers: Record<string, string> = { Accept: 'application/json', Authorization: auth }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    let res: Response
    try {
      res = await doFetch(base + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
        signal,
      })
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
      throw new SettingsApiError(0, 'network', 'Our server could not be reached')
    }
    let data: unknown = null
    try {
      data = await res.json()
    } catch {
      // not JSON
    }
    if (!res.ok) {
      const d = (data ?? {}) as { code?: unknown; message?: unknown }
      throw new SettingsApiError(res.status, typeof d.code === 'string' ? d.code : 'unknown', typeof d.message === 'string' ? d.message : `HTTP ${res.status}`)
    }
    return data as T
  }

  const enc = encodeURIComponent
  return {
    defaults: (signal) => request('GET', '/defaults', undefined, signal),
    catalog: () => request('GET', '/admin/catalog'),
    putDefault: (key, value, everyone) => request('PUT', `/admin/defaults/${enc(key)}`, { value, everyone }),
    removeDefault: (key) => request('DELETE', `/admin/defaults/${enc(key)}`),
    putPreset: (preset) => request('PUT', `/admin/presets/${enc(preset.id)}`, { name: preset.name, prefs: preset.prefs, jellyfin: preset.jellyfin }),
    removePreset: (id) => request('DELETE', `/admin/presets/${enc(id)}`),
  }
}
