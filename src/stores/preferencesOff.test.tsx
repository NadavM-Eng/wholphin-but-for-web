// With SETTINGS_SYNC_ENABLED off (the default): the preferences store behaves as before settings followed the person — this browser only, no move of old values, no sync, no marks or row menu.
// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const readDoc = vi.fn()
const writeDoc = vi.fn()
vi.mock('../api/settingsCatalog/displayDocs', () => ({ readSettingsDoc: readDoc, updateSettingsDoc: writeDoc }))

const { setAppConfig } = await import('../api/config')
const prefs = await import('./preferences')
const { refreshPrefs } = await import('./prefsSync')
const { useSessionStore, userKey } = await import('./session')
const { initI18n } = await import('../i18n')
const { PrefRowFrame } = await import('../features/settings/PrefRowFrame')
const { ClickPreference } = await import('../features/settings/ClickPreference')

const SERVER = '0'.repeat(31) + '1'
const USER = 'a'.repeat(32)
const U = userKey(SERVER, USER)

beforeAll(async () => {
  setAppConfig({})
  await initI18n('en')
})
beforeEach(() => {
  localStorage.clear()
  prefs.loadUserPrefs(null)
  readDoc.mockReset()
  writeDoc.mockReset()
})
afterEach(() => {
  cleanup()
  prefs.loadUserPrefs(null)
  localStorage.clear()
})

describe('settings sync off (the default)', () => {
  it('is off unless our server says so', () => {
    expect(prefs.syncEnabled()).toBe(false)
  })

  it('signing in reads this browser as before and moves nothing', () => {
    localStorage.setItem('wholphin.prefs.app.v1', JSON.stringify({ themeColors: 'GREEN', maxBitrate: 1000 }))
    localStorage.setItem(`wholphin.prefs.user.v1.${U}`, JSON.stringify({ subtitleMode: 'ALWAYS' }))
    prefs.loadUserPrefs(U)
    expect(prefs.getPref('themeColors')).toBe('GREEN')
    expect(prefs.getPref('subtitleMode')).toBe('ALWAYS')
    expect(prefs.usePrefsStore.getState().sources).toEqual({})
    // nothing moved, nothing marked, no copy of an account
    expect(JSON.parse(localStorage.getItem('wholphin.prefs.app.v1')!)).toEqual({ themeColors: 'GREEN', maxBitrate: 1000 })
    expect(JSON.parse(localStorage.getItem(`wholphin.prefs.user.v1.${U}`)!)).toEqual({ subtitleMode: 'ALWAYS' })
    expect(localStorage.getItem(`wholphin.prefs.migrated.v1.${U}`)).toBeNull()
    expect(localStorage.getItem(`wholphin.prefs.cache.v1.${U}`)).toBeNull()
  })

  it('a change goes to this browser only: AppPreferences per browser, the per-user few per person', () => {
    prefs.loadUserPrefs(U)
    prefs.setPref('themeColors', 'RED')
    prefs.setPref('subtitleMode', 'NONE')
    expect(JSON.parse(localStorage.getItem('wholphin.prefs.app.v1')!)).toEqual({ themeColors: 'RED' })
    expect(JSON.parse(localStorage.getItem(`wholphin.prefs.user.v1.${U}`)!)).toEqual({ subtitleMode: 'NONE' })
    expect(localStorage.getItem(`wholphin.prefs.cache.v1.${U}`)).toBeNull()
    // "only on this device" does nothing; reset writes the default as before
    prefs.setDeviceOnly('themeColors', true)
    expect(prefs.isDeviceOnly('themeColors')).toBe(false)
    prefs.resetPref('themeColors')
    expect(prefs.getPref('themeColors')).toBe('PURPLE')
    expect(JSON.parse(localStorage.getItem('wholphin.prefs.app.v1')!)).toEqual({})
  })

  it('never reads or writes the account', async () => {
    useSessionStore.setState({ current: { server: { id: SERVER }, user: { id: USER }, userDto: {}, api: {} } as never })
    prefs.loadUserPrefs(U)
    prefs.setPref('themeColors', 'RED')
    await refreshPrefs()
    expect(readDoc).not.toHaveBeenCalled()
    expect(writeDoc).not.toHaveBeenCalled()
    useSessionStore.setState({ current: null })
  })

  it('rows have no mark, no "more" button and no menu', () => {
    prefs.loadUserPrefs(U)
    const { container } = render(
      <PrefRowFrame prefKey="themeColors" title="Theme">
        <ClickPreference id="ThemeColors" title="Theme" summary="Purple" />
      </PrefRowFrame>,
    )
    expect(container.querySelector('[data-pref-more]')).toBeNull()
    expect(container.querySelector('[data-pref-mark]')).toBeNull()
  })
})
