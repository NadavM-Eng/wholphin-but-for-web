// The admin side of default settings as pure functions: the settings that follow a person grouped like app Settings, their values in words, the changes to one person's documents, and what applying a preset would change.
import type { UserConfiguration } from '@jellyfin/sdk/lib/generated-client/models'
import { applyMineOps, parseManagedDoc, parseMineDoc, resolveKey, type Layers } from '../../../api/settingsCatalog/layers'
import type { DefaultValue, JellyfinField, JellyfinFields, ManagedDoc, MineDoc, Preset } from '../../../api/settingsCatalog/types'
import { JELLYFIN_FIELDS } from '../../../api/settingsCatalog/types'
import { cleanJellyfinFields, isPortableKey, validPrefValue } from '../../../api/settingsCatalog/values'
import { PREFERENCE_DEFAULTS, PREFERENCE_META, PREFERENCE_PORTABILITY, type PreferenceKey, type PreferenceMeta } from '../../../stores/preferences.gen'
import { optionIndex, sliderSpec, sliderSummary, titleKeyOf, type Translate } from '../../settings/prefModel'

export interface SettingDesc {
  key: PreferenceKey
  meta: PreferenceMeta
  titleKey: string
}

export interface SettingGroup {
  /** string key of the group title (the app's Settings group) */
  titleKey: string
  settings: SettingDesc[]
}

/** Not editable from the panel: a list of item types with no option list to choose from. */
const NOT_EDITABLE: ReadonlySet<string> = new Set(['searchExcludedTypes'])

/** The settings that follow a person, in the app's own order, grouped under its Settings group titles. */
export function portableGroups(): SettingGroup[] {
  const groups = new Map<string, SettingGroup>()
  for (const meta of PREFERENCE_META) {
    const key = meta.key
    if (!key || PREFERENCE_PORTABILITY[key] !== 'portable' || NOT_EDITABLE.has(key)) continue
    const titleKey = titleKeyOf(meta)
    if (!titleKey) continue
    const group = meta.screens[0]?.group ?? 'web_admin_settings_other'
    let g = groups.get(group)
    if (!g) groups.set(group, (g = { titleKey: group, settings: [] }))
    g.settings.push({ key, meta, titleKey })
  }
  return [...groups.values()]
}

export interface ValueTextContext {
  t: Translate
  /** a language code's name (cultures from Jellyfin), or null */
  languageName?: (code: string) => string | null
  /** a UI locale tag's name, or null */
  localeName?: (tag: string) => string | null
}

/** A value as the person would read it in Settings. */
export function valueText(desc: SettingDesc, value: unknown, ctx: ValueTextContext): string {
  const { t } = ctx
  const { key, meta } = desc
  if (key === 'userInterfaceLanguage') return value == null ? t('web_admin_settings_device_language') : (ctx.localeName?.(String(value)) ?? String(value))
  if (key === 'preferredAudioLang' || key === 'preferredSubtitleLang') {
    if (value === '' || value == null) return t('web_admin_settings_use_profile')
    if (value === '_any-language') return t('any_language')
    return ctx.languageName?.(String(value)) ?? String(value)
  }
  if (meta.widget === 'slider' && typeof value === 'number') {
    if (meta.valueList && !meta.valueList.includes(value)) return t('web_admin_settings_no_limit')
    const spec = sliderSpec(meta)
    return sliderSummary(meta, spec.toUi(value), value, t)
  }
  if (meta.options) {
    if (Array.isArray(value)) {
      if (!value.length) return t('web_admin_settings_none')
      return value.map((v) => t(meta.options![optionIndex(meta.options!, v)].labelKey)).join(', ')
    }
    return t(meta.options[optionIndex(meta.options, value)].labelKey)
  }
  if (typeof value === 'boolean') return t(value ? 'enabled' : 'disabled')
  if (Array.isArray(value)) return value.length ? value.join(', ') : t('web_admin_settings_none')
  return String(value)
}

/**
 * A name or value placed inside a sentence, isolated from its direction (FSI … PDI): a Latin name inside a Hebrew
 * sentence, or a Hebrew value inside quotes, keeps the quotes and the full stop where they belong.
 */
export const isolate = (s: string): string => `\u2068${s}\u2069`

/** The built-in preset's name in the panel's language; a preset the owner named keeps that name. */
export function presetName(preset: Pick<Preset, 'id' | 'name'>, t: (k: string) => string): string {
  return preset.id === 'hebrew' && preset.name === 'Hebrew viewers' ? t('web_admin_settings_preset_hebrew') : preset.name
}

export function builtinValue(key: PreferenceKey): unknown {
  return PREFERENCE_DEFAULTS[key]
}

// ---------------------------------------------------------------------------------------------
// One person's documents

export interface PersonDocs {
  mine: MineDoc
  managed: ManagedDoc
}

export function personLayers(docs: PersonDocs, defaults: Record<string, DefaultValue>): Layers {
  return { mine: docs.mine.values, managed: docs.managed.values, defaults }
}

/** What the person sees for `key` on a device with no "only on this device" for it, and where it comes from. */
export function personValue(key: PreferenceKey, layers: Layers) {
  const r = resolveKey(key, layers)
  return r ?? { value: PREFERENCE_DEFAULTS[key], source: 'builtin' as const, at: 0 }
}

/** Sets one value for the person, as the administrator, now. A value the person's app would drop is refused here. */
export function setManaged(json: string | null, key: string, value: unknown, at: number, by = 'admin'): string {
  if (!isPortableKey(key) || !validPrefValue(key, value)) throw new Error(`not a valid value for ${key}`)
  const doc = parseManagedDoc(json)
  doc.values[key] = { v: value, at, by }
  return JSON.stringify(doc)
}

/** Takes back a value the administrator set; the person's own choice or the default shows again. */
export function removeManaged(json: string | null, key: string): string {
  const doc = parseManagedDoc(json)
  delete doc.values[key]
  return JSON.stringify(doc)
}

/** Forgets the person's own choice for one key (they can choose again). */
export function removeMine(json: string | null, key: string, at: number): string {
  return JSON.stringify(applyMineOps(parseMineDoc(json), [{ key, at, remove: true }]))
}

/** One waiting change on a person's page: a value for them, or back to their own (your value taken back). */
export type DraftEntry = { kind: 'set'; value: unknown } | { kind: 'back' }

/** Applies the page's waiting changes to the person's administrator document in one write. */
export function applyPersonDraft(json: string | null, draft: Readonly<Record<string, DraftEntry>>, at: number): string {
  let out = json
  for (const [key, d] of Object.entries(draft)) out = d.kind === 'set' ? setManaged(out, key, d.value, at) : removeManaged(out, key)
  return out ?? JSON.stringify(parseManagedDoc(null))
}

/** What the person would see for `key` once your value for them is taken back. */
export function personValueWithoutYours(key: PreferenceKey, layers: Layers) {
  const managed = { ...layers.managed }
  delete managed[key]
  return personValue(key, { ...layers, managed })
}

/** Writes a preset's app settings into the person's administrator document, each marked with the preset. */
export function applyPresetManaged(json: string | null, preset: Pick<Preset, 'id' | 'prefs'>, at: number): string {
  const doc = parseManagedDoc(json)
  for (const [k, v] of Object.entries(preset.prefs)) doc.values[k] = { v, at, by: `preset:${preset.id}` }
  doc.presets = [...doc.presets.filter((p) => p !== preset.id), preset.id]
  return JSON.stringify(doc)
}

/**
 * The person's Jellyfin configuration with the preset's fields; every other field as it was. Only the seven fields a
 * preset may set get through, whatever the caller passes (security review F2).
 */
export function applyPresetJellyfin(config: UserConfiguration, fields: JellyfinFields): UserConfiguration {
  return { ...config, ...cleanJellyfinFields(fields) }
}

export interface Change {
  kind: 'app' | 'jellyfin'
  key: string
  from: unknown
  to: unknown
}

/** What applying the preset would change for this person (values already equal are left out). */
export function presetChanges(preset: Pick<Preset, 'prefs' | 'jellyfin'>, layers: Layers, config: UserConfiguration | undefined): Change[] {
  const out: Change[] = []
  for (const [k, to] of Object.entries(preset.prefs)) {
    const from = personValue(k as PreferenceKey, layers).value
    if (JSON.stringify(from) !== JSON.stringify(to)) out.push({ kind: 'app', key: k, from, to })
  }
  for (const f of JELLYFIN_FIELDS) {
    if (!(f in preset.jellyfin)) continue
    const to = preset.jellyfin[f]
    const from = (config as Record<JellyfinField, unknown> | undefined)?.[f]
    if ((from ?? '') !== (to ?? '')) out.push({ kind: 'jellyfin', key: f, from, to })
  }
  return out
}
