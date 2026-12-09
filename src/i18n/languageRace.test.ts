// A slow-loading language chosen first (startup, signed out) must not land after the person's own language and undo it.
import { beforeAll, describe, expect, it } from 'vitest'
import { i18next, initI18n, setLanguage } from '.'

beforeAll(async () => {
  localStorage.clear()
  await initI18n('en')
})

describe('setLanguage ordering', () => {
  it('the latest call wins even when an earlier one finishes loading later', async () => {
    localStorage.setItem('wholphin.language.v1', 'ar') // the sign-in page's choice, locale not loaded yet
    const startup = setLanguage(null) // follows the remembered choice, has to load it
    const own = setLanguage('en') // the signed-in person's own setting
    await Promise.all([startup, own])
    expect(i18next.language).toBe('en')
    expect(document.documentElement.lang).toBe('en')
  })
})
