// Tests for the lazy admin text loader.
import { createInstance } from 'i18next'
import { describe, expect, it } from 'vitest'
import { loadAdminTexts } from './adminTexts'

async function fresh() {
  const i = createInstance()
  await i.init({ lng: 'en', resources: { en: { translation: { home: 'Home' } } } })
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
})
