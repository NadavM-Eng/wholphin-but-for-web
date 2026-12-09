// Keeps the signed-in person's settings in step with the servers: reads their own and their administrator-set documents from Jellyfin and the defaults from our server, saves this device's changes, and reads again when the tab comes back.
import { getAppConfig } from '../api/config'
import { readString } from '../lib/storage'
import { settingsApi } from '../api/settingsCatalog'
import { readSettingsDoc, updateSettingsDoc } from '../api/settingsCatalog/displayDocs'
import { applyMineOps, cleanDefaults, parseManagedDoc, parseMineDoc, settleMigrated } from '../api/settingsCatalog/layers'
import { MANAGED_DOC_ID, MINE_DOC_ID } from '../api/settingsCatalog/types'
import { MIGRATED_AT, onMineChanged, pinLocally, prefsUser, readPrefsCache, syncEnabled, updatePrefsCache, usePrefsStore } from './preferences'
import { useSessionStore, userKey, type CurrentSession } from './session'

const SAVE_DELAY_MS = 800
const RETRY_MS = 30_000
/** Coming back to the tab reads again at most this often. */
const REFRESH_EVERY_MS = 30_000
const ACCOUNT_CHANGE_DELAY_MS = 2_000

/**
 * `localStorage['wholphin.prefs.sync'] = 'off'` keeps this browser's settings to itself: nothing is read from or saved
 * to the account. The e2e sign-in setup sets it, so a test that changes a setting cannot leak it into later tests
 * through the shared test account (e2e/auth.setup.ts); a sync test removes it. Read at every call.
 */
export const SYNC_SWITCH_KEY = 'wholphin.prefs.sync'
// our server's switch first (SETTINGS_SYNC_ENABLED, off by default), then this browser's
const syncOff = () => !syncEnabled() || readString(SYNC_SWITCH_KEY) === 'off'

function currentFor(user: string): CurrentSession | null {
  const cur = useSessionStore.getState().current
  return cur && userKey(cur.server.id, cur.user.id) === user ? cur : null
}

let lastRefresh = 0
let refreshing: Promise<void> | null = null

/** Reads the person's two documents and the defaults; whatever fails keeps the copy this browser has. */
export function refreshPrefs(): Promise<void> {
  const user = prefsUser()
  if (!user || syncOff()) return Promise.resolve()
  if (refreshing) return refreshing
  const cur = currentFor(user)
  if (!cur) return Promise.resolve()
  lastRefresh = Date.now()
  const userId = cur.user.id
  refreshing = (async () => {
    const [mine, managed, defaults] = await Promise.allSettled([
      readSettingsDoc(cur.api, userId, MINE_DOC_ID),
      readSettingsDoc(cur.api, userId, MANAGED_DOC_ID),
      getAppConfig().settingsDefaults ? settingsApi.defaults() : Promise.resolve(null),
    ])
    if (prefsUser() !== user) return
    updatePrefsCache(user, (c) => {
      if (mine.status === 'fulfilled') {
        c.mine = parseMineDoc(mine.value.json)
        // first sync: this browser's old values meet the account (never overwrite it, never lose them)
        const settled = settleMigrated(c.mine, c.pending, MIGRATED_AT)
        c.pending = settled.ops
        pinLocally(user, settled.pins)
      }
      if (managed.status === 'fulfilled') c.managed = parseManagedDoc(managed.value.json)
      if (defaults.status === 'fulfilled' && defaults.value) c.defaults = cleanDefaults(defaults.value.defaults)
    })
    if (readPrefsCache(user).pending.length) scheduleSave(0)
  })().finally(() => {
    refreshing = null
  })
  return refreshing
}

let saveTimer: ReturnType<typeof setTimeout> | null = null
let saving = false

function scheduleSave(delay = SAVE_DELAY_MS) {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    void savePending()
  }, delay)
}

/** Saves this device's pending changes into the person's own document (merged key by key with what is there). */
async function savePending(): Promise<void> {
  const user = prefsUser()
  if (!user || saving || syncOff()) return
  const cur = currentFor(user)
  if (!cur) return
  const ops = readPrefsCache(user).pending
  if (!ops.length) return
  saving = true
  try {
    let pins: Record<string, unknown> = {}
    const json = await updateSettingsDoc(cur.api, cur.user.id, MINE_DOC_ID, (old) => {
      const doc = parseMineDoc(old)
      // another device may have moved its old values in since the last read: the same rule as on refresh
      const settled = settleMigrated(doc, ops, MIGRATED_AT)
      pins = settled.pins
      return JSON.stringify(applyMineOps(doc, settled.ops))
    })
    pinLocally(user, pins)
    updatePrefsCache(user, (c) => {
      c.mine = parseMineDoc(json)
      // changes made while this was saving stay pending
      c.pending = c.pending.filter((p) => !ops.some((o) => o.key === p.key && o.at === p.at))
    })
  } catch {
    // offline, signed out meanwhile, server busy: the changes stay in this browser and go out later
    scheduleSave(RETRY_MS)
  } finally {
    saving = false
  }
  if (prefsUser() === user && readPrefsCache(user).pending.length && !saveTimer) scheduleSave()
}

let bound = false

/** Starts the sync: on every sign-in, on saved changes, and when the tab comes back into view. */
export function bindPrefsSync() {
  if (bound) return
  bound = true
  // the preferences store follows the session (bindPrefsToSession); a new person there means a new read here
  if (prefsUser()) void refreshPrefs()
  usePrefsStore.subscribe((s, prev) => {
    if (s.user !== prev.user && s.user) void refreshPrefs()
  })
  onMineChanged(() => scheduleSave())
  // Jellyfin tells an open app when the person's account changed (liveUpdates.ts puts it in the session). A preset
  // writes Jellyfin's settings first and ours a moment later: read ours again shortly after, not only on the next return.
  useSessionStore.subscribe((s, prev) => {
    const cfg = s.current?.userDto?.Configuration
    const old = prev.current?.userDto?.Configuration
    if (!cfg || !old || cfg === old || s.current?.user.id !== prev.current?.user.id) return
    setTimeout(() => void refreshPrefs(), ACCOUNT_CHANGE_DELAY_MS)
  })
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefresh > REFRESH_EVERY_MS) void refreshPrefs()
      // leaving the tab: save now rather than in a moment the page may not get
      if (document.visibilityState === 'hidden' && saveTimer) {
        clearTimeout(saveTimer)
        saveTimer = null
        void savePending()
      }
    })
  }
}
