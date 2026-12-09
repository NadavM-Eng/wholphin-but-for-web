// Preferences store: built-in defaults, then (for the signed-in person) the server defaults, values the administrator set for them and their own choices, then "only on this device"; device-only keys stay in this browser.
//
// Keys/defaults/metadata are generated (preferences.gen.ts). Upstream keeps AppPreferences per device; here the
// portable keys follow the person through their Jellyfin display preferences (owner's decision, 2026-12-08; plan:
// docs/spec/settings/default-settings-research.md section 3). The network side is src/stores/prefsSync.ts; this file
// is the synchronous part: what is on screen, the browser's copies, and the person's pending changes.
import { create } from 'zustand'
import { getAppConfig } from '../api/config'
import { useShallow } from 'zustand/react/shallow'
import { applyMineOps, cleanDefaults, emptyManaged, emptyMine, parseManagedDoc, parseMineDoc, resolveAll, type Layers, type MineOp } from '../api/settingsCatalog/layers'
import { isPortableKey } from '../api/settingsCatalog/values'
import type { DefaultValue, ManagedDoc, MineDoc, PrefSource } from '../api/settingsCatalog/types'
import { readJson, removeKey, writeJson } from '../lib/storage'
import {
  PREFERENCE_DEFAULTS,
  PREFERENCE_META,
  PREFERENCE_PORTABILITY,
  PREFERENCE_SCOPE,
  type PreferenceKey,
  type Preferences,
} from './preferences.gen'
import { useSessionStore, userKey } from './session'

export * from './preferences.gen'

/** This browser's document: device-only keys (and, before a person's first sign-in with this version, portable ones). */
const APP_KEY = 'wholphin.prefs.app.v1'
/** Before settings followed the person: the few per-person keys, per `server:user`. Moved into the account once. */
const LEGACY_USER_PREFIX = 'wholphin.prefs.user.v1.'
/** Portable keys this person keeps "only on this device", with their values. */
const LOCAL_PREFIX = 'wholphin.prefs.local.v1.'
/** The person's layers as last read from the servers, and their changes not yet saved there. */
const CACHE_PREFIX = 'wholphin.prefs.cache.v1.'
const MIGRATED_PREFIX = 'wholphin.prefs.migrated.v1.'

/**
 * The time given to choices moved in from this browser's old storage: older than anything chosen since, so the
 * account's own choices, a value the administrator set and a default for everyone all win over them.
 */
export const MIGRATED_AT = 1000

const ALL_KEYS = Object.keys(PREFERENCE_DEFAULTS) as PreferenceKey[]
export const PORTABLE_KEYS: readonly PreferenceKey[] = ALL_KEYS.filter((k) => PREFERENCE_PORTABILITY[k] === 'portable')

export const isPortable = (k: PreferenceKey) => PREFERENCE_PORTABILITY[k] === 'portable'

/**
 * Whether settings follow the person (our server's SETTINGS_SYNC_ENABLED, published in /config.json). Off (the
 * default, and the Vite dev server), the store behaves exactly as before: this browser only, AppPreferences per
 * browser and the few per-user values per `server:user` (the `legacy*` functions below), no layers, no marks, no
 * row menu, no move of old values. /config.json is read before a session is restored, so the mode is known in time.
 */
export const syncEnabled = (): boolean => getAppConfig().settingsSync === true

// ---- off: the store as it was before settings followed the person ----

function legacyPick(source: Partial<Record<PreferenceKey, unknown>> | null, scope: 'app' | 'user'): Partial<Record<PreferenceKey, unknown>> {
  const out: Partial<Record<PreferenceKey, unknown>> = {}
  if (!source || typeof source !== 'object') return out
  for (const k of ALL_KEYS) if (PREFERENCE_SCOPE[k] === scope && k in source) out[k] = source[k]
  return out
}

function legacyCompose(user: string | null): Preferences {
  const app = legacyPick(readJson(APP_KEY), 'app')
  const usr = user ? legacyPick(readJson(LEGACY_USER_PREFIX + user), 'user') : {}
  return { ...PREFERENCE_DEFAULTS, ...app, ...usr } as Preferences
}

/** Stores only what differs from the default, so a later change of a built-in default reaches whoever never touched it. */
function legacyPersist(scope: 'app' | 'user', values: Preferences, user: string | null) {
  const doc: Partial<Record<PreferenceKey, unknown>> = {}
  for (const k of ALL_KEYS) {
    if (PREFERENCE_SCOPE[k] !== scope) continue
    if (JSON.stringify(values[k]) !== JSON.stringify(PREFERENCE_DEFAULTS[k])) doc[k] = values[k]
  }
  if (scope === 'app') writeJson(APP_KEY, doc)
  else if (user) writeJson(LEGACY_USER_PREFIX + user, doc)
}

export interface SourceInfo {
  source: PrefSource
  /** when it was chosen or set (ms) */
  at?: number
  /** for `admin`: `admin` or `preset:<id>` */
  by?: string
}

export interface PrefsCache {
  mine: MineDoc
  managed: ManagedDoc
  defaults: Record<string, DefaultValue>
  /** this device's changes to the person's own document, oldest first */
  pending: MineOp[]
}

interface PrefsState {
  values: Preferences
  /** `serverId:userId` whose values are loaded, or null */
  user: string | null
  /** where each key's value comes from; a key not listed is the built-in default */
  sources: Partial<Record<PreferenceKey, SourceInfo>>
}

function emptyCache(): PrefsCache {
  return { mine: emptyMine(), managed: emptyManaged(), defaults: {}, pending: [] }
}

export function readPrefsCache(user: string): PrefsCache {
  const raw = readJson<Partial<PrefsCache>>(CACHE_PREFIX + user)
  if (!raw || typeof raw !== 'object') return emptyCache()
  // the copies are checked again on every read, as when they came from the servers
  return {
    mine: raw.mine ? parseMineDoc(JSON.stringify(raw.mine)) : emptyMine(),
    managed: raw.managed ? parseManagedDoc(JSON.stringify(raw.managed)) : emptyManaged(),
    defaults: cleanDefaults(raw.defaults),
    pending: Array.isArray(raw.pending)
      ? raw.pending.filter((p): p is MineOp => !!p && typeof p === 'object' && typeof p.key === 'string' && isPortableKey(p.key) && typeof p.at === 'number')
      : [],
  }
}

function writePrefsCache(user: string, cache: PrefsCache) {
  writeJson(CACHE_PREFIX + user, cache)
}

function readLocal(user: string): Partial<Record<PreferenceKey, unknown>> {
  const raw = readJson<Record<string, unknown>>(LOCAL_PREFIX + user)
  const out: Partial<Record<PreferenceKey, unknown>> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const k of PORTABLE_KEYS) if (k in raw) out[k] = raw[k]
  return out
}

function writeLocal(user: string, local: Partial<Record<PreferenceKey, unknown>>) {
  if (Object.keys(local).length) writeJson(LOCAL_PREFIX + user, local)
  else removeKey(LOCAL_PREFIX + user)
}

function readAppDoc(): Partial<Record<PreferenceKey, unknown>> {
  const raw = readJson<Record<string, unknown>>(APP_KEY)
  const out: Partial<Record<PreferenceKey, unknown>> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const k of ALL_KEYS) if (k in raw) out[k] = raw[k]
  return out
}

/** Keeps what differs from the default, so a later change of a built-in default reaches this device. */
function writeAppDoc(values: Preferences, keepPortable: boolean) {
  const old = readAppDoc()
  const doc: Partial<Record<PreferenceKey, unknown>> = {}
  for (const k of ALL_KEYS) {
    if (isPortable(k)) {
      // portable keys live here only while nobody is signed in (moved into the account at the next sign-in)
      if (keepPortable && JSON.stringify(values[k]) !== JSON.stringify(PREFERENCE_DEFAULTS[k])) doc[k] = values[k]
      else if (!keepPortable && k in old) doc[k] = old[k]
      continue
    }
    if (JSON.stringify(values[k]) !== JSON.stringify(PREFERENCE_DEFAULTS[k])) doc[k] = values[k]
  }
  writeJson(APP_KEY, doc)
}

/** Layers of the person with this device's unsaved changes applied. */
export function layersOf(cache: PrefsCache): Layers {
  return { mine: applyMineOps(cache.mine, cache.pending).values, managed: cache.managed.values, defaults: cache.defaults }
}

function compose(user: string | null): Pick<PrefsState, 'values' | 'sources'> {
  if (!syncEnabled()) return { values: legacyCompose(user), sources: {} }
  const app = readAppDoc()
  const values: Record<string, unknown> = { ...PREFERENCE_DEFAULTS }
  const sources: Partial<Record<PreferenceKey, SourceInfo>> = {}
  for (const k of ALL_KEYS) {
    if (!(k in app)) continue
    if (!isPortable(k) || !user) {
      values[k] = app[k]
      sources[k] = { source: 'device' }
    }
  }
  if (!user) return { values: values as unknown as Preferences, sources }
  const resolved = resolveAll(PORTABLE_KEYS, layersOf(readPrefsCache(user)))
  for (const [k, r] of resolved) {
    values[k] = r.value
    sources[k as PreferenceKey] = { source: r.source, at: r.at, by: r.by }
  }
  const local = readLocal(user)
  for (const k of Object.keys(local) as PreferenceKey[]) {
    values[k] = local[k]
    sources[k] = { source: 'device' }
  }
  return { values: values as unknown as Preferences, sources }
}

export const usePrefsStore = create<PrefsState>()(() => ({ ...compose(null), user: null }))

/** Select from preferences: `usePrefs((p) => p.themeColors)` or `usePrefs('themeColors')`. */
export function usePrefs<K extends PreferenceKey>(key: K): Preferences[K]
export function usePrefs<T>(selector: (p: Preferences) => T): T
export function usePrefs<T>(sel: PreferenceKey | ((p: Preferences) => T)): unknown {
  return usePrefsStore((s) => (typeof sel === 'function' ? sel(s.values) : s.values[sel]))
}

/** Where the value of `key` comes from for the person on this device (undefined = built-in default). */
export function usePrefSource(key: PreferenceKey | null): SourceInfo | undefined {
  // every recompose makes new source objects: compare their fields, so a row re-renders only when its own changed
  const info = usePrefsStore(useShallow((s) => (key && s.sources[key]) || NO_SOURCE))
  return info === NO_SOURCE ? undefined : info
}

const NO_SOURCE: SourceInfo = { source: 'builtin' }

export function getPrefs(): Preferences {
  return usePrefsStore.getState().values
}

export function getPref<K extends PreferenceKey>(key: K): Preferences[K] {
  return usePrefsStore.getState().values[key]
}

/** Side effects embedded in upstream setters (spec 06 §2.2). */
function withSideEffects<K extends PreferenceKey>(values: Preferences, key: K, value: Preferences[K]): Preferences {
  const next = { ...values, [key]: value }
  if ((key === 'ac3Supported' && value === false) || (key === 'downMixStereo' && value === true)) {
    next.preferAc3ForSurround = false
  }
  return next
}

type Listener = () => void
const mineListeners = new Set<Listener>()

/** prefsSync listens: the person's own document has changes to save. */
export function onMineChanged(fn: Listener): () => void {
  mineListeners.add(fn)
  return () => mineListeners.delete(fn)
}

function recompose() {
  const { user } = usePrefsStore.getState()
  usePrefsStore.setState(compose(user))
}

/** Adds a change of the person's own choices (saved to the account by prefsSync). */
function queueMine(user: string, op: MineOp) {
  const cache = readPrefsCache(user)
  // one pending change per key is enough: the latest
  cache.pending = [...cache.pending.filter((p) => p.key !== op.key), op]
  writePrefsCache(user, cache)
  for (const fn of mineListeners) fn()
}

export function setPref<K extends PreferenceKey>(key: K, value: Preferences[K]) {
  const { values, user } = usePrefsStore.getState()
  const next = withSideEffects(values, key, value)
  if (!syncEnabled()) {
    usePrefsStore.setState({ values: next })
    legacyPersist('app', next, user)
    if (PREFERENCE_SCOPE[key] === 'user') legacyPersist('user', next, user)
    return
  }
  if (!user || !isPortable(key)) {
    writeAppDoc(next, !user)
  } else {
    const local = readLocal(user)
    if (key in local) {
      local[key] = value
      writeLocal(user, local)
    } else {
      queueMine(user, { key, at: Date.now(), set: value })
    }
    // a side effect may have changed a device-only key
    if (next.preferAc3ForSurround !== values.preferAc3ForSurround) writeAppDoc(next, false)
  }
  usePrefsStore.setState({ values: next })
  recompose()
}

/** "Reset to default": forgets this person's choice (and "only on this device") for one key. */
export function resetPref(key: PreferenceKey) {
  if (!syncEnabled()) return setPref(key, PREFERENCE_DEFAULTS[key])
  const { values, user } = usePrefsStore.getState()
  if (!user || !isPortable(key)) {
    writeAppDoc({ ...values, [key]: PREFERENCE_DEFAULTS[key] }, !user)
  } else {
    const local = readLocal(user)
    if (key in local) {
      delete local[key]
      writeLocal(user, local)
    }
    queueMine(user, { key, at: Date.now(), remove: true })
  }
  recompose()
}

/** Whether a portable key is kept "only on this device" for the signed-in person. */
export function isDeviceOnly(key: PreferenceKey): boolean {
  const { user } = usePrefsStore.getState()
  return syncEnabled() && !!user && isPortable(key) && key in readLocal(user)
}

/**
 * "Only on this device" on: the value on screen stays, but only here; off: this device follows the account again
 * (the value kept here is dropped, not sent to the account).
 */
export function setDeviceOnly(key: PreferenceKey, on: boolean) {
  const { values, user } = usePrefsStore.getState()
  if (!syncEnabled() || !user || !isPortable(key)) return
  const local = readLocal(user)
  if (on) local[key] = values[key]
  else delete local[key]
  writeLocal(user, local)
  recompose()
}

/**
 * Reset preferences to defaults. `app`: this device's settings (device-only keys and "only on this device");
 * `user`: the person's own choices in their account (on every device); `all`: both.
 */
export function resetPrefs(scope: 'app' | 'user' | 'all' = 'all') {
  const { user } = usePrefsStore.getState()
  if (!syncEnabled()) {
    if (scope !== 'user') removeKey(APP_KEY)
    if (scope !== 'app' && user) removeKey(LEGACY_USER_PREFIX + user)
    usePrefsStore.setState({ values: legacyCompose(user), sources: {} })
    return
  }
  if (scope !== 'user') {
    removeKey(APP_KEY)
    if (user) removeKey(LOCAL_PREFIX + user)
  }
  if (scope !== 'app' && user) {
    const cache = readPrefsCache(user)
    const now = Date.now()
    const keys = new Set([...Object.keys(cache.mine.values), ...cache.pending.map((p) => p.key)])
    cache.pending = [...keys].map((key) => ({ key, at: now, remove: true as const }))
    writePrefsCache(user, cache)
    for (const fn of mineListeners) fn()
  }
  recompose()
}

/** Reset the subtitle style group (upstream `resetSubtitles()`). */
export function resetSubtitlePrefs() {
  for (const m of PREFERENCE_META) {
    if (m.key && m.screens.some((s) => s.screen === 'SUBTITLE_STYLE')) resetPref(m.key)
  }
}

// ---------------------------------------------------------------------------------------------
// prefsSync's side: the servers' copies and the pending changes

/** The signed-in person's `server:user`, or null. */
export function prefsUser(): string | null {
  return usePrefsStore.getState().user
}

/**
 * Keeps these values on this device only (first sync: this browser's old value differs from the account's). A key
 * already kept here is left as it is.
 */
export function pinLocally(user: string, pins: Readonly<Record<string, unknown>>) {
  const keys = Object.keys(pins).filter((k): k is PreferenceKey => (PORTABLE_KEYS as readonly string[]).includes(k))
  if (!keys.length) return
  const local = readLocal(user)
  for (const k of keys) if (!(k in local)) local[k] = pins[k]
  writeLocal(user, local)
}

/** Replaces what the servers said (and drops pending changes that were saved) and shows the result. */
export function updatePrefsCache(user: string, fn: (cache: PrefsCache) => void) {
  const cache = readPrefsCache(user)
  fn(cache)
  writePrefsCache(user, cache)
  if (usePrefsStore.getState().user === user) recompose()
}

/**
 * Once per person per browser (plan 3.8): the values this browser kept before settings followed the person become
 * pending choices dated `MIGRATED_AT` (older than any real choice). At the first sync (prefsSync.ts, settleMigrated)
 * a key the account lacks goes up; a key the account already has is never overwritten, and where its value differs
 * this browser keeps its own as "only on this device", so nothing on its screen changes. A value the administrator
 * set or a default for everyone is newer and wins. The portable keys then leave this browser's shared document:
 * another person signing in here starts from their own account.
 */
export function migrateLegacyPrefs(user: string) {
  if (!syncEnabled() || readJson<boolean>(MIGRATED_PREFIX + user)) return
  const app = readAppDoc()
  const legacyUser = readJson<Record<string, unknown>>(LEGACY_USER_PREFIX + user) ?? {}
  const moved: Record<string, unknown> = {}
  for (const k of PORTABLE_KEYS) {
    if (k in app) moved[k] = app[k]
    if (k in legacyUser) moved[k] = legacyUser[k]
  }
  const cache = readPrefsCache(user)
  for (const [key, v] of Object.entries(moved)) {
    if (!cache.pending.some((p) => p.key === key)) cache.pending.unshift({ key, at: MIGRATED_AT, set: v })
  }
  writePrefsCache(user, cache)
  const deviceOnly: Record<string, unknown> = {}
  for (const k of ALL_KEYS) if (!isPortable(k) && k in app) deviceOnly[k] = app[k]
  writeJson(APP_KEY, deviceOnly)
  removeKey(LEGACY_USER_PREFIX + user)
  writeJson(MIGRATED_PREFIX + user, true)
  if (Object.keys(moved).length) for (const fn of mineListeners) fn()
}

/** Loads the given person's values (or clears them). Called on session change. */
export function loadUserPrefs(user: string | null) {
  if (usePrefsStore.getState().user === user) return
  if (user) migrateLegacyPrefs(user)
  usePrefsStore.setState({ user, ...compose(user) })
}

let bound = false
/** Keep the person's values in sync with the session store. */
export function bindPrefsToSession() {
  if (bound) return
  bound = true
  const sync = () => {
    const cur = useSessionStore.getState().current
    loadUserPrefs(cur ? userKey(cur.server.id, cur.user.id) : null)
  }
  sync()
  useSessionStore.subscribe(sync)
}
