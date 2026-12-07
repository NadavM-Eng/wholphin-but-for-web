// What a plugin's settings page may ask the admin panel to do on its behalf (the explicit allowance of the sandboxed host): read and save its own settings, read its own pages, list people by name, and, for the plugins listed here, their own named settings and API paths. Every message is type-checked, every path is made canonical before it is checked, and only the canonical path is sent; anything else is refused.

export type BridgeCall =
  | { op: 'getPluginConfiguration'; pluginId: string }
  | { op: 'updatePluginConfiguration'; pluginId: string; config: unknown }
  | { op: 'getNamedConfiguration'; key: string }
  | { op: 'updateNamedConfiguration'; key: string; config: unknown }
  | { op: 'getPage'; name: string }
  | { op: 'getUsers' }
  | { op: 'request'; method: string; path: string; body?: unknown }

export interface ApiRule {
  method: 'GET' | 'POST'
  /** A path below the server address, without a leading slash. */
  path: string
  /** `exact`: only that path; `below`: that path or anything under it (on a "/" boundary). */
  match: 'exact' | 'below'
}

export interface PluginAllowance {
  pluginId: string
  /** Names of the files this plugin offers (`/web/ConfigurationPages` with its id). */
  pages: ReadonlySet<string>
  /** Named server settings the plugin owns (Playback Reporting keeps its settings under `playback_reporting`). */
  named: readonly string[]
  /** The plugin's own API paths. */
  api: readonly ApiRule[]
}

/**
 * Per-plugin extras, kept explicit: each entry was read from the plugin's own settings page (2026-12-05). A plugin not
 * listed gets only its own settings, its pages and the list of people. A Map, so an id like "__proto__" finds nothing.
 */
const EXTRAS = new Map<string, Pick<PluginAllowance, 'named' | 'api'>>([
  // Playback Reporting: its settings live in a named configuration; the page reads its own reports
  ['5c53438191a343cb907a35aa02eb9d2c', { named: ['playback_reporting'], api: [{ method: 'GET', path: 'user_usage_stats', match: 'below' }] }],
  // TMDb (built-in): the page reads the image sizes TMDb offers
  ['b8715ed16c4745289ad3f72deb539cd4', { named: [], api: [{ method: 'GET', path: 'tmdb/ClientConfiguration', match: 'exact' }] }],
])

const norm = (id: string) => id.replace(/-/g, '').toLowerCase()

export function allowanceFor(pluginId: string, pages: readonly { Name?: string | null; PluginId?: string | null }[]): PluginAllowance {
  const id = norm(pluginId)
  const extra = EXTRAS.get(id) ?? { named: [], api: [] }
  return { pluginId: id, pages: new Set(pages.filter((p) => p.PluginId && norm(p.PluginId) === id && p.Name).map((p) => p.Name as string)), ...extra }
}

/** Characters a path and its query may hold: no control characters, spaces, backslashes or quotes. */
const SAFE = /^[A-Za-z0-9._~\-/%=&?+,]+$/
const MAX_PATH = 2048

/**
 * The path as the server would see it, or null. It must be plain (only SAFE characters, no "." or ".." segment, no
 * empty segment, no encoded dot, slash or backslash, no leading slash or scheme), and the browser's own URL parser
 * must give back exactly the same path: what is checked is what is sent.
 */
export function canonicalPath(raw: unknown): { path: string; search: string } | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_PATH || !SAFE.test(raw)) return null
  if (/%2e|%2f|%5c/i.test(raw) || raw.startsWith('/')) return null
  const [path = '', ...rest] = raw.split('?')
  if (rest.length > 1) return null
  const segments = path.split('/')
  if (segments.some((s) => s === '' || s === '.' || s === '..')) return null
  let u: URL
  try {
    u = new URL(`/${raw}`, 'http://bridge.invalid/')
  } catch {
    return null
  }
  if (u.origin !== 'http://bridge.invalid' || u.pathname !== `/${path}`) return null
  return { path, search: u.search }
}

const ruleAllows = (r: ApiRule, method: string, path: string) => r.method === method && (r.match === 'exact' ? path === r.path : path === r.path || path.startsWith(`${r.path}/`))

/** Null when the call is allowed, otherwise why not. */
export function refusal(call: BridgeCall, a: PluginAllowance): string | null {
  switch (call.op) {
    case 'getPluginConfiguration':
    case 'updatePluginConfiguration':
      return norm(call.pluginId) === a.pluginId ? null : 'another plugin’s settings'
    case 'getNamedConfiguration':
    case 'updateNamedConfiguration':
      return a.named.includes(call.key) ? null : `server settings "${call.key}"`
    case 'getPage':
      return a.pages.has(call.name) ? null : `page "${call.name}" of another plugin`
    case 'getUsers':
      return null
    case 'request': {
      const c = canonicalPath(call.path)
      if (c == null) return 'a path outside the plugin’s own API'
      const method = call.method.toUpperCase()
      return a.api.some((r) => ruleAllows(r, method, c.path)) ? null : `${method} ${c.path}`
    }
    default:
      return 'an unknown request'
  }
}

const str = (v: unknown, max = 512): v is string => typeof v === 'string' && v.length > 0 && v.length <= max

/** A message's `call` field as a BridgeCall, or null when any field has the wrong type. */
export function parseCall(x: unknown): BridgeCall | null {
  if (typeof x !== 'object' || x === null) return null
  const c = x as Record<string, unknown>
  switch (c.op) {
    case 'getPluginConfiguration':
      return str(c.pluginId, 64) ? { op: c.op, pluginId: c.pluginId } : null
    case 'updatePluginConfiguration':
      return str(c.pluginId, 64) && typeof c.config === 'object' && c.config !== null && !Array.isArray(c.config) ? { op: c.op, pluginId: c.pluginId, config: c.config } : null
    case 'getNamedConfiguration':
      return str(c.key, 64) ? { op: c.op, key: c.key } : null
    case 'updateNamedConfiguration':
      return str(c.key, 64) && typeof c.config === 'object' && c.config !== null ? { op: c.op, key: c.key, config: c.config } : null
    case 'getPage':
      return str(c.name, 200) ? { op: c.op, name: c.name } : null
    case 'getUsers':
      return { op: 'getUsers' }
    case 'request':
      return str(c.method, 8) && /^(GET|POST)$/i.test(c.method) && str(c.path, MAX_PATH) ? { op: 'request', method: c.method, path: c.path, body: c.body } : null
    default:
      return null
  }
}
