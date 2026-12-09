// The preferences store with layers: migration from this browser's old storage, the person's own choices, values the administrator set, defaults, "only on this device" and reset.
// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { setAppConfig } from '../api/config'
import {
  getPref,
  isDeviceOnly,
  loadUserPrefs,
  MIGRATED_AT,
  readPrefsCache,
  resetPref,
  resetPrefs,
  setDeviceOnly,
  setPref,
  updatePrefsCache,
  usePrefsStore,
} from './preferences'

const U = 'aaaa:bbbb'
const source = (k: Parameters<typeof getPref>[0]) => usePrefsStore.getState().sources[k]?.source

// these are the behaviours with SETTINGS_SYNC_ENABLED on; preferencesOff.test.ts has the default, off
beforeAll(() => setAppConfig({ settingsSync: true }))
afterAll(() => setAppConfig({}))

beforeEach(() => {
  localStorage.clear()
  loadUserPrefs(null)
})
afterEach(() => {
  loadUserPrefs(null)
  localStorage.clear()
})

describe('signed out', () => {
  it('keeps everything in this browser, as before', () => {
    setPref('themeColors', 'GREEN')
    setPref('maxBitrate', 1000)
    expect(JSON.parse(localStorage.getItem('wholphin.prefs.app.v1')!)).toEqual({ themeColors: 'GREEN', maxBitrate: 1000 })
    expect(getPref('themeColors')).toBe('GREEN')
  })
})

describe('first sign-in with this version', () => {
  it("moves this browser's portable values into the person's pending choices, dated as old; device keys stay", () => {
    localStorage.setItem('wholphin.prefs.app.v1', JSON.stringify({ themeColors: 'GREEN', maxBitrate: 1000 }))
    localStorage.setItem(`wholphin.prefs.user.v1.${U}`, JSON.stringify({ subtitleMode: 'ALWAYS' }))
    loadUserPrefs(U)
    expect(readPrefsCache(U).pending).toEqual(
      expect.arrayContaining([
        { key: 'themeColors', at: MIGRATED_AT, set: 'GREEN' },
        { key: 'subtitleMode', at: MIGRATED_AT, set: 'ALWAYS' },
      ]),
    )
    expect(JSON.parse(localStorage.getItem('wholphin.prefs.app.v1')!)).toEqual({ maxBitrate: 1000 })
    expect(localStorage.getItem(`wholphin.prefs.user.v1.${U}`)).toBeNull()
    expect(getPref('themeColors')).toBe('GREEN')
    expect(getPref('maxBitrate')).toBe(1000)
  })

  it("a choice already in the account wins over this browser's old value", () => {
    localStorage.setItem('wholphin.prefs.app.v1', JSON.stringify({ themeColors: 'GREEN' }))
    loadUserPrefs(U)
    updatePrefsCache(U, (c) => {
      c.mine = { v: 1, values: { themeColors: { v: 'RED', at: 5000 } } }
    })
    expect(getPref('themeColors')).toBe('RED')
  })

  it('runs once per person per browser', () => {
    loadUserPrefs(U)
    loadUserPrefs(null)
    localStorage.setItem('wholphin.prefs.app.v1', JSON.stringify({ themeColors: 'GREEN' }))
    loadUserPrefs(U)
    expect(readPrefsCache(U).pending).toEqual([])
  })
})

describe('signed in', () => {
  beforeEach(() => loadUserPrefs(U))

  it("a choice is the person's own, even when it equals the built-in default", () => {
    setPref('themeColors', 'PURPLE')
    expect(source('themeColors')).toBe('mine')
    expect(readPrefsCache(U).pending).toEqual([expect.objectContaining({ key: 'themeColors', set: 'PURPLE' })])
    // portable keys stay out of this browser's document
    expect(JSON.parse(localStorage.getItem('wholphin.prefs.app.v1') ?? '{}')).toEqual({})
  })

  it('a value the administrator set later wins, and shows where it came from', () => {
    setPref('themeColors', 'GREEN')
    updatePrefsCache(U, (c) => {
      c.managed = { v: 1, values: { themeColors: { v: 'RED', at: Date.now() + 1000, by: 'admin' } }, presets: [] }
    })
    expect(getPref('themeColors')).toBe('RED')
    expect(usePrefsStore.getState().sources.themeColors).toMatchObject({ source: 'admin', by: 'admin' })
  })

  it('a default for people who never chose shows until the person chooses', () => {
    updatePrefsCache(U, (c) => {
      c.defaults = { showClock: { v: false, at: 10, everyone: false } }
    })
    expect(getPref('showClock')).toBe(false)
    expect(source('showClock')).toBe('default')
    setPref('showClock', true)
    expect(getPref('showClock')).toBe(true)
  })

  it('"Only on this device" keeps the value here and stops sending changes to the account', () => {
    setPref('themeColors', 'GREEN')
    setDeviceOnly('themeColors', true)
    expect(isDeviceOnly('themeColors')).toBe(true)
    setPref('themeColors', 'ORANGE')
    expect(getPref('themeColors')).toBe('ORANGE')
    expect(source('themeColors')).toBe('device')
    expect(readPrefsCache(U).pending.find((p) => p.key === 'themeColors')).toMatchObject({ set: 'GREEN' })
    // off again: the account's value
    setDeviceOnly('themeColors', false)
    expect(getPref('themeColors')).toBe('GREEN')
  })

  it('reset forgets the choice; the administrator or default value comes back', () => {
    updatePrefsCache(U, (c) => {
      c.managed = { v: 1, values: { showLogos: { v: false, at: 10, by: 'preset:hebrew' } }, presets: ['hebrew'] }
    })
    setPref('showLogos', true)
    expect(getPref('showLogos')).toBe(true)
    resetPref('showLogos')
    expect(getPref('showLogos')).toBe(false)
    expect(source('showLogos')).toBe('admin')
  })

  it('device-only keys stay in this browser for everyone on it', () => {
    setPref('maxBitrate', 2000)
    expect(JSON.parse(localStorage.getItem('wholphin.prefs.app.v1')!)).toEqual({ maxBitrate: 2000 })
    expect(readPrefsCache(U).pending).toEqual([])
  })

  it('reset all: this device and the account choices', () => {
    setPref('maxBitrate', 2000)
    setPref('themeColors', 'GREEN')
    resetPrefs('all')
    expect(getPref('maxBitrate')).not.toBe(2000)
    expect(getPref('themeColors')).toBe('PURPLE')
    expect(readPrefsCache(U).pending).toEqual([expect.objectContaining({ key: 'themeColors', remove: true })])
  })
})
