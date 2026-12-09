// Fails when a `web_` string in extra/en.json has no Hebrew in extra/he.json, or when a Hebrew string drops or renames a {{placeholder}}.
import { describe, expect, it } from 'vitest'
import en from './extra/en.json'
import he from './extra/he.json'

const PLURAL = /_(zero|one|two|few|many|other)$/
const holders = (text: string) => [...new Set(text.match(/\{\{[^}]+\}\}/g) ?? [])].sort()
const enTexts = en as Record<string, string>
// upstream string arrays (e.g. hdr_override_modes) live in he.json too; only strings are checked here
const heTexts = Object.fromEntries(Object.entries(he).filter((e): e is [string, string] => typeof e[1] === 'string'))
const enKeys = Object.keys(enTexts).filter((k) => k.startsWith('web_'))

/** English key -> the Hebrew keys that must exist for it (a plural group needs one, two and other). */
function required(key: string): string[] {
  if (!PLURAL.test(key)) return [key]
  const base = key.replace(PLURAL, '')
  const isGroup = `${base}_one` in enTexts && `${base}_other` in enTexts
  return isGroup ? [`${base}_one`, `${base}_two`, `${base}_other`] : [key]
}

describe('Hebrew web_ strings', () => {
  it('has Hebrew for every web_ key in en.json', () => {
    const missing = [...new Set(enKeys.flatMap(required))].filter((k) => !(k in heTexts) || !String(heTexts[k]).trim())
    expect(missing, `missing Hebrew for ${missing.length} keys`).toEqual([])
  })

  it('has no Hebrew key that English lacks', () => {
    const known = new Set(enKeys.flatMap(required))
    const stray = Object.keys(heTexts).filter((k) => k.startsWith('web_') && !known.has(k) && !(k in enTexts))
    expect(stray).toEqual([])
  })

  it('keeps the {{placeholders}} of every translated string', () => {
    const bad = enKeys
      .filter((k) => !PLURAL.test(k) && typeof heTexts[k] === 'string')
      .filter((k) => holders(enTexts[k]).join() !== holders(heTexts[k]).join())
    expect(bad).toEqual([])
  })
})
