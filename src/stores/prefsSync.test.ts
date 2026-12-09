// The settings sync against a fake Jellyfin: a change is saved into the person's own document, a newer choice from another device and a value the administrator set arrive on refresh, and a failed save is kept and retried.
// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const docs = new Map<string, string | null>()
let failWrites = 0
vi.mock('../api/settingsCatalog/displayDocs', () => ({
  readSettingsDoc: async (_api: unknown, userId: string, docId: string) => ({ dto: {}, json: docs.get(`${userId}:${docId}`) ?? null }),
  updateSettingsDoc: async (_api: unknown, userId: string, docId: string, change: (json: string | null) => string) => {
    if (failWrites > 0) {
      failWrites--
      throw new Error('offline')
    }
    const next = change(docs.get(`${userId}:${docId}`) ?? null)
    docs.set(`${userId}:${docId}`, next)
    return next
  },
}))
vi.mock('../api/settingsCatalog', () => ({ settingsApi: { defaults: async () => ({ defaults: {}, updatedAt: 1 }) } }))

const { setAppConfig } = await import('../api/config')
const { getPref, loadUserPrefs, readPrefsCache, setPref, usePrefsStore } = await import('./preferences')
const { bindPrefsSync, refreshPrefs } = await import('./prefsSync')
const { useSessionStore, userKey } = await import('./session')

const SERVER = '0'.repeat(31) + '1'
const USER = 'a'.repeat(32)
const U = userKey(SERVER, USER)
const mineKey = `${USER}:wholphin-web-mine`

beforeAll(() => {
  // the behaviours with SETTINGS_SYNC_ENABLED on (preferencesOff.test.ts: off, the default)
  setAppConfig({ settingsSync: true })
  vi.useFakeTimers()
  bindPrefsSync()
})
afterAll(() => {
  vi.useRealTimers()
  setAppConfig({})
})

beforeEach(async () => {
  docs.clear()
  failWrites = 0
  localStorage.clear()
  loadUserPrefs(null)
  useSessionStore.setState({ current: { server: { id: SERVER }, user: { id: USER }, userDto: {}, api: {} } as never })
  loadUserPrefs(U)
  await vi.runAllTimersAsync()
})

describe('settings sync', () => {
  it("saves a change into the person's own document and clears it from pending", async () => {
    setPref('themeColors', 'GREEN')
    expect(readPrefsCache(U).pending).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(900)
    expect(JSON.parse(docs.get(mineKey)!).values.themeColors.v).toBe('GREEN')
    expect(readPrefsCache(U).pending).toHaveLength(0)
    expect(getPref('themeColors')).toBe('GREEN')
  })

  it('a newer choice made on another device and a value the administrator set arrive on refresh', async () => {
    docs.set(mineKey, JSON.stringify({ v: 1, values: { themeColors: { v: 'RED', at: Date.now() + 5 } } }))
    docs.set(`${USER}:wholphin-web-managed`, JSON.stringify({ v: 1, values: { showClock: { v: false, at: Date.now(), by: 'admin' } }, presets: [] }))
    await refreshPrefs()
    expect(getPref('themeColors')).toBe('RED')
    expect(getPref('showClock')).toBe(false)
    expect(usePrefsStore.getState().sources.showClock?.source).toBe('admin')
  })

  it("first sync on an old browser: nothing on its screen changes, nothing in the account is overwritten", async () => {
    // this browser before the update: theme red, clock off (old storage, no dates); another device already moved green
    loadUserPrefs(null)
    localStorage.clear()
    localStorage.setItem('wholphin.prefs.app.v1', JSON.stringify({ themeColors: 'RED', showClock: false, maxBitrate: 1000 }))
    docs.set(mineKey, JSON.stringify({ v: 1, values: { themeColors: { v: 'GREEN', at: 1000 } } }))
    loadUserPrefs(U)
    expect(getPref('themeColors')).toBe('RED')
    await refreshPrefs()
    await vi.advanceTimersByTimeAsync(900)
    // the screen: as before; the differing theme stays here only
    expect(getPref('themeColors')).toBe('RED')
    expect(usePrefsStore.getState().sources.themeColors?.source).toBe('device')
    expect(getPref('showClock')).toBe(false)
    expect(getPref('maxBitrate')).toBe(1000)
    // the account: green kept, the clock (which it lacked) added
    const account = JSON.parse(docs.get(mineKey)!).values
    expect(account.themeColors.v).toBe('GREEN')
    expect(account.showClock.v).toBe(false)
    expect(readPrefsCache(U).pending).toEqual([])
  })

  it("with the e2e switch, nothing is read from or saved to the account", async () => {
    localStorage.setItem('wholphin.prefs.sync', 'off')
    docs.set(`${USER}:wholphin-web-managed`, JSON.stringify({ v: 1, values: { showClock: { v: false, at: Date.now(), by: 'admin' } }, presets: [] }))
    await refreshPrefs()
    expect(getPref('showClock')).toBe(true)
    setPref('themeColors', 'GREEN')
    await vi.advanceTimersByTimeAsync(31_000)
    expect(docs.get(mineKey)).toBeUndefined()
    expect(getPref('themeColors')).toBe('GREEN')
  })

  it('keeps a change when saving fails and sends it later', async () => {
    failWrites = 1
    setPref('showLogos', false)
    await vi.advanceTimersByTimeAsync(900)
    expect(readPrefsCache(U).pending).toHaveLength(1)
    expect(docs.get(mineKey)).toBeUndefined()
    await vi.advanceTimersByTimeAsync(31_000)
    expect(JSON.parse(docs.get(mineKey)!).values.showLogos.v).toBe(false)
    expect(readPrefsCache(U).pending).toHaveLength(0)
  })
})
