// The settings catalog our server keeps in DATA_DIR/settings.json: the administrator's default settings and presets, checked and capped on every change.
import { seedPresets } from '../../src/api/settingsCatalog/presets.ts'
import type { Catalog, DefaultValue, Preset } from '../../src/api/settingsCatalog/types.ts'
import { cleanJellyfinFields, cleanPortablePrefs, isPortableKey, validPrefValue } from '../../src/api/settingsCatalog/values.ts'

/** A request the catalog refuses: `code` and an HTTP status for the answer. */
export class CatalogError extends Error {
  readonly code: 'invalid' | 'not_found' | 'too_large'
  readonly status: 400 | 404 | 413
  constructor(code: CatalogError['code'], message: string) {
    super(message)
    this.code = code
    this.status = code === 'not_found' ? 404 : code === 'too_large' ? 413 : 400
  }
}

/** The whole file stays small: everyone reads the defaults on every sign-in. */
export const CATALOG_MAX_BYTES = 64 * 1024
export const MAX_PRESETS = 20
const PRESET_ID = /^[a-z0-9-]{1,32}$/
/** Security review (settings plan, C3): short, no control characters, no direction controls (shown as text). */
const NAME_MAX = 40
const BIDI = new Set([0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069])

export function initCatalog(now: number): Catalog {
  return { defaults: {}, presets: seedPresets().map((p) => ({ ...p, updatedAt: now })), updatedAt: now }
}

function validTime(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 8.64e15
}

function cleanName(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim()
  if (!s || s.length > NAME_MAX) return null
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 32 || (c >= 127 && c < 160) || BIDI.has(c)) return null
  }
  return s
}

const ADMIN_ID = /^[0-9a-f]{32}$/

function cleanBy(v: unknown): string | undefined {
  return typeof v === 'string' && ADMIN_ID.test(v) ? v : undefined
}

/** Turns what the file holds into a valid catalog: broken entries are dropped, never the whole file. */
export function reviveCatalog(raw: unknown): Catalog {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<Catalog>
  const defaults: Record<string, DefaultValue> = {}
  if (o.defaults && typeof o.defaults === 'object') {
    for (const [k, d] of Object.entries(o.defaults)) {
      if (d && isPortableKey(k) && validTime(d.at) && validPrefValue(k, d.v)) defaults[k] = { v: d.v, at: d.at, everyone: d.everyone === true, by: cleanBy(d.by) }
    }
  }
  const presets: Preset[] = []
  for (const p of Array.isArray(o.presets) ? o.presets : []) {
    const name = cleanName(p?.name)
    if (!p || typeof p.id !== 'string' || !PRESET_ID.test(p.id) || !name || presets.some((x) => x.id === p.id)) continue
    presets.push({ id: p.id, name, prefs: cleanPortablePrefs(p.prefs), jellyfin: cleanJellyfinFields(p.jellyfin), updatedAt: validTime(p.updatedAt) ? p.updatedAt : 1, updatedBy: cleanBy(p.updatedBy) })
    if (presets.length >= MAX_PRESETS) break
  }
  return { defaults, presets, updatedAt: validTime(o.updatedAt) ? o.updatedAt : 1 }
}

function checkSize(c: Catalog) {
  if (Buffer.byteLength(JSON.stringify(c), 'utf8') > CATALOG_MAX_BYTES) throw new CatalogError('too_large', 'The settings catalog would be too large')
}

/** Sets the default of one portable key. `everyone`: also over choices people made before now. `by`: the administrator's id (C4). */
export function putDefault(c: Catalog, key: string, body: Record<string, unknown>, now: number, by?: string): Catalog {
  if (!isPortableKey(key)) throw new CatalogError('invalid', 'Not a setting that follows the person')
  if (!('value' in body) || !validPrefValue(key, body.value)) throw new CatalogError('invalid', 'Not a valid value for this setting')
  if (body.everyone !== undefined && typeof body.everyone !== 'boolean') throw new CatalogError('invalid', '"everyone" must be true or false')
  c.defaults[key] = { v: body.value, at: now, everyone: body.everyone === true, by: cleanBy(by) }
  c.updatedAt = now
  checkSize(c)
  return c
}

export function removeDefault(c: Catalog, key: string, now: number): Catalog {
  if (!Object.hasOwn(c.defaults, key)) throw new CatalogError('not_found', 'No default for this setting')
  delete c.defaults[key]
  c.updatedAt = now
  return c
}

/** Adds or replaces a preset. Unknown keys and fields are refused, not dropped, so the editor never loses a value quietly. */
export function putPreset(c: Catalog, id: string, body: Record<string, unknown>, now: number, by?: string): Catalog {
  if (!PRESET_ID.test(id)) throw new CatalogError('invalid', 'A preset id is 1 to 32 lower-case letters, digits or dashes')
  const name = cleanName(body.name)
  if (!name) throw new CatalogError('invalid', `A preset needs a name of 1 to ${NAME_MAX} characters`)
  const rawPrefs = body.prefs && typeof body.prefs === 'object' && !Array.isArray(body.prefs) ? (body.prefs as Record<string, unknown>) : null
  const rawJf = body.jellyfin && typeof body.jellyfin === 'object' && !Array.isArray(body.jellyfin) ? (body.jellyfin as Record<string, unknown>) : {}
  if (!rawPrefs) throw new CatalogError('invalid', '"prefs" must be an object')
  const prefs = cleanPortablePrefs(rawPrefs)
  const jellyfin = cleanJellyfinFields(rawJf)
  if (Object.keys(prefs).length !== Object.keys(rawPrefs).length) throw new CatalogError('invalid', 'A preset setting is unknown, stays on the device, or has an invalid value')
  if (Object.keys(jellyfin).length !== Object.keys(rawJf).length) throw new CatalogError('invalid', 'A Jellyfin setting is unknown or has an invalid value')
  const i = c.presets.findIndex((p) => p.id === id)
  const next: Preset = { id, name, prefs, jellyfin, updatedAt: now, updatedBy: cleanBy(by) }
  if (i >= 0) c.presets[i] = next
  else if (c.presets.length >= MAX_PRESETS) throw new CatalogError('too_large', `At most ${MAX_PRESETS} presets`)
  else c.presets.push(next)
  c.updatedAt = now
  checkSize(c)
  return c
}

export function removePreset(c: Catalog, id: string, now: number): Catalog {
  const i = c.presets.findIndex((p) => p.id === id)
  if (i < 0) throw new CatalogError('not_found', 'No such preset')
  c.presets.splice(i, 1)
  c.updatedAt = now
  return c
}
