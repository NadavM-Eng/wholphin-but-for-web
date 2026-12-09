import { describe, expect, it } from 'vitest'
import { speechLang, whisperLanguage } from './voiceLang'

describe('speechLang', () => {
  it('gives Hebrew as he-IL, never iw or a bare he', () => {
    expect(speechLang('he', [])).toBe('he-IL')
    expect(speechLang('iw', [])).toBe('he-IL')
    expect(speechLang('he', ['iw-IL', 'en-US'])).toBe('he-IL')
  })
  it("keeps the app's own region, else takes the browser's region for the same language, else the usual one", () => {
    expect(speechLang('en-GB', ['en-US'])).toBe('en-GB')
    expect(speechLang('pt-BR', [])).toBe('pt-BR')
    expect(speechLang('en', ['he-IL', 'en-AU'])).toBe('en-AU')
    expect(speechLang('en', ['he-IL', 'en'])).toBe('en-US')
    expect(speechLang('de', [])).toBe('de-DE')
    expect(speechLang('zh-TW', [])).toBe('zh-TW')
  })
  it('falls back to the bare language, or en-US without one', () => {
    expect(speechLang('kab', [])).toBe('kab')
    expect(speechLang('', [])).toBe('en-US')
  })
})

describe('whisperLanguage', () => {
  it("forces the app's language where Whisper knows it", () => {
    expect(whisperLanguage('he')).toBe('he')
    expect(whisperLanguage('iw')).toBe('he')
    expect(whisperLanguage('en-GB')).toBe('en')
    expect(whisperLanguage('nb-NO')).toBe('no')
    expect(whisperLanguage('zh-TW')).toBe('zh')
  })
  it('lets the model detect a language it has no token for', () => {
    expect(whisperLanguage('kab')).toBeNull()
  })
})
