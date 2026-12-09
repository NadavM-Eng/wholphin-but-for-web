// Tests for the lazy admin text loader.
import { createInstance } from 'i18next'
import { describe, expect, it } from 'vitest'
import { languageOf, loadAdminTexts } from './adminTexts'

async function fresh() {
  const i = createInstance()
  await i.init({ lng: 'en', fallbackLng: 'en', resources: { en: { translation: { home: 'Home' } } } })
  return i
}

describe('loadAdminTexts', () => {
  it('adds every area file and keeps the existing keys', async () => {
    const i = await fresh()
    await loadAdminTexts(i, {
      a: async () => ({ default: { web_admin_a_x: 'A' } }),
      b: async () => ({ default: { web_admin_b_y: 'B' } }),
    })
    expect(i.t('web_admin_a_x')).toBe('A')
    expect(i.t('web_admin_b_y')).toBe('B')
    expect(i.t('home')).toBe('Home')
  })

  it('loads once per instance', async () => {
    const i = await fresh()
    let calls = 0
    const files = { a: async () => (calls++, { default: { web_admin_a_x: 'A' } }) }
    await Promise.all([loadAdminTexts(i, files), loadAdminTexts(i, files)])
    await loadAdminTexts(i, files)
    expect(calls).toBe(1)
  })

  it('retries after a failed load', async () => {
    const i = await fresh()
    let fail = true
    const files = {
      a: async () => {
        if (fail) throw new Error('offline')
        return { default: { web_admin_a_x: 'A' } }
      },
    }
    await expect(loadAdminTexts(i, files)).rejects.toThrow('offline')
    fail = false
    await loadAdminTexts(i, files)
    expect(i.t('web_admin_a_x')).toBe('A')
  })

  it('picks up the real area files, shell.json included', async () => {
    const i = await fresh()
    await loadAdminTexts(i)
    expect(i.t('web_admin_shell_title')).toBe('Admin')
  })
  it('adds each language file to its own language, English when the path names none', async () => {
    expect(languageOf('./extra/admin/he/devices.json')).toBe('he')
    expect(languageOf('./extra/admin/en/shell.json')).toBe('en')
    expect(languageOf('a')).toBe('en')
    const real = await fresh()
    await loadAdminTexts(real, undefined, 'he-IL')
    expect(real.getFixedT('he')('web_admin_shell_title')).toBe('ניהול')
    // a key Hebrew lacks falls back to English
    const i = await fresh()
    await loadAdminTexts(i, {
      './extra/admin/en/a.json': async () => ({ default: { web_admin_a_x: 'A', web_admin_a_y: 'B' } }),
      './extra/admin/he/a.json': async () => ({ default: { web_admin_a_x: 'א' } }),
    }, 'he')
    expect(i.getFixedT('he')('web_admin_a_x')).toBe('א')
    expect(i.getFixedT('he')('web_admin_a_y')).toBe('B')
  })
  it('loads only English and the language asked for, each once', async () => {
    const i = await fresh()
    const calls: string[] = []
    const files = {
      './extra/admin/en/a.json': async () => (calls.push('en'), { default: { web_admin_a_x: 'A' } }),
      './extra/admin/he/a.json': async () => (calls.push('he'), { default: { web_admin_a_x: 'א' } }),
      './extra/admin/ar/a.json': async () => (calls.push('ar'), { default: { web_admin_a_x: 'ع' } }),
    }
    await loadAdminTexts(i, files, 'en')
    expect(calls).toEqual(['en'])
    await loadAdminTexts(i, files, 'he-IL')
    await loadAdminTexts(i, files, 'he')
    expect(calls).toEqual(['en', 'he'])
  })
})
