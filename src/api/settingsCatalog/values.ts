// Checks a settings value against the generated preference metadata (portable keys only) and the Jellyfin fields a preset may set; used by the app, the admin panel and our server.
import { PREFERENCE_DEFAULTS, PREFERENCE_META, PREFERENCE_PORTABILITY, type PreferenceKey } from '../../stores/preferences.gen.ts'
import { JELLYFIN_FIELDS, JELLYFIN_SUBTITLE_MODES, type JellyfinFields } from './types.ts'

const META_BY_KEY = new Map(PREFERENCE_META.filter((m) => m.key).map((m) => [m.key as string, m]))

export function isPrefKey(key: string): key is PreferenceKey {
  return Object.prototype.hasOwnProperty.call(PREFERENCE_DEFAULTS, key)
}

/** A key that follows the person (and that the administrator may set). */
export function isPortableKey(key: string): key is PreferenceKey {
  return isPrefKey(key) && PREFERENCE_PORTABILITY[key] === 'portable'
}

const MAX_LIST = 50
const UNIT_FACTOR: Record<string, number> = { seconds: 1000, hours: 3_600_000 }

/**
 * Every value is closed (security review of the settings plan): a member of the option list, a number within the
 * slider's range, a language code, or a known item type name. Nothing free-form, so no value can carry an address
 * or markup. The only keys without an option list are handled by name.
 */
const CLOSED_STRING: Readonly<Record<string, (v: string) => boolean>> = {
  // ISO 639-2 code, '' = "use your profile setting", '_any-language' = no preference
  preferredAudioLang: (v) => v === '' || v === '_any-language' || /^[a-z]{3}$/.test(v),
  preferredSubtitleLang: (v) => v === '' || v === '_any-language' || /^[a-z]{3}$/.test(v),
  // a BaseItemKind name
  searchExcludedTypes: (v) => /^[A-Za-z]{1,40}$/.test(v),
}

function numberInRange(key: string, v: number): boolean {
  // the built-in value is always one the app can hold (MaxDaysNextUp's -1, "no limit", is past its list)
  if (v === PREFERENCE_DEFAULTS[key as PreferenceKey]) return true
  const meta = META_BY_KEY.get(key)
  if (meta?.valueList) return meta.valueList.includes(v)
  if (meta?.min == null || meta.max == null) return Math.abs(v) <= 1e9
  const factor = meta.storedUnit === 'ms' && meta.uiUnit ? (UNIT_FACTOR[meta.uiUnit] ?? 1) : 1
  const ui = v / factor
  return ui >= meta.min && ui <= meta.max
}

/** Whether `v` is a value the app could have stored for `key` itself. */
export function validPrefValue(key: string, v: unknown): boolean {
  if (!isPrefKey(key)) return false
  const def = PREFERENCE_DEFAULTS[key] as unknown
  const meta = META_BY_KEY.get(key)
  const options = meta?.options?.map((o) => o.value)
  const closed = CLOSED_STRING[key]
  if (key === 'userInterfaceLanguage') return v === null || (typeof v === 'string' && /^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{1,8}){0,3}$/.test(v))
  if (Array.isArray(def)) {
    if (!Array.isArray(v) || v.length > MAX_LIST) return false
    if (new Set(v).size !== v.length) return false
    return v.every((x) => (options ? options.includes(x as never) : !!closed && typeof x === 'string' && closed(x)))
  }
  if (typeof def === 'boolean') return typeof v === 'boolean'
  if (typeof def === 'number') return typeof v === 'number' && Number.isInteger(v) && numberInRange(key, v)
  if (typeof def === 'string') return options ? options.includes(v as never) : !!closed && typeof v === 'string' && closed(v)
  return false
}

/** Keeps the portable keys with valid values; anything else is dropped. */
export function cleanPortablePrefs(raw: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (isPortableKey(k) && validPrefValue(k, v)) out[k] = v
  }
  return out
}

/** Three-letter language code (ISO 639-2) or empty ("no preference"). */
function langCode(v: unknown): v is string {
  return typeof v === 'string' && (v === '' || /^[a-z]{3}$/.test(v))
}

/** Keeps the Jellyfin fields a preset may set, with valid values. */
export function cleanJellyfinFields(raw: unknown): JellyfinFields {
  const out: JellyfinFields = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  const r = raw as Record<string, unknown>
  for (const f of JELLYFIN_FIELDS) {
    const v = r[f]
    if (v === undefined) continue
    switch (f) {
      case 'AudioLanguagePreference':
      case 'SubtitleLanguagePreference':
        if (langCode(v)) out[f] = v
        break
      case 'SubtitleMode':
        if (JELLYFIN_SUBTITLE_MODES.includes(v as never)) out[f] = v as JellyfinFields['SubtitleMode']
        break
      default:
        if (typeof v === 'boolean') out[f] = v
    }
  }
  return out
}
