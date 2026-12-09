// Checks the Hebrew admin texts against the English ones: every area file translated, every key present (plurals as one/two/other), no stray keys, and the same {{placeholders}}.
import { describe, expect, it } from 'vitest'

type Texts = Record<string, string>
const ALL = import.meta.glob<Texts>('./extra/admin/*/*.json', { eager: true, import: 'default' })
const PLURAL = /_(zero|one|two|few|many|other)$/
const read = (lang: string, file: string): Texts => {
  const texts = ALL[`./extra/admin/${lang}/${file}`]
  if (!texts) throw new Error(`no ${lang}/${file}`)
  return texts
}
const base = (key: string) => key.replace(PLURAL, '')
const holders = (text: string) => new Set(text.match(/\{\{[^}]+\}\}/g) ?? [])

/**
 * English keys grouped: a plural group (a base with both _one and _other) by its base, every other key by itself. A
 * key like `…_apps_other` ("Other") with no _one beside it is an ordinary key.
 */
function groups(en: Record<string, string>) {
  const out = new Map<string, { plural: boolean; sample: string }>()
  const isPlural = (k: string) => PLURAL.test(k) && `${base(k)}_one` in en && `${base(k)}_other` in en
  for (const [k, v] of Object.entries(en)) {
    const plural = isPlural(k)
    const b = plural ? base(k) : k
    const known = out.get(b)
    // the "other" form carries every placeholder
    if (!known || (plural && k.endsWith('_other'))) out.set(b, { plural, sample: v })
  }
  return out
}

const files = Object.keys(ALL)
  .filter((p) => p.startsWith('./extra/admin/en/'))
  .map((p) => p.slice('./extra/admin/en/'.length))

describe('Hebrew admin texts', () => {
  it.each(files)('%s is translated in full', (file) => {
    const en = read('en', file)
    const he = read('he', file)
    const missing: string[] = []
    const wrongHolders: string[] = []
    for (const [b, { plural, sample }] of groups(en)) {
      const keys = plural ? ['one', 'two', 'other'].map((c) => `${b}_${c}`) : [b]
      for (const k of keys) {
        const v = he[k]
        if (typeof v !== 'string' || v.trim() === '') {
          missing.push(k)
          continue
        }
        const want = holders(sample)
        const got = holders(v)
        // a one/two form may say the number (or what it counts) in words instead of a placeholder
        const needed = plural && !k.endsWith('_other') ? [] : [...want]
        if (needed.some((h) => !got.has(h)) || [...got].some((h) => !want.has(h))) wrongHolders.push(k)
      }
    }
    const known = groups(en)
    const stray = Object.keys(he).filter((k) => !(known.has(k) && !known.get(k)?.plural) && !(PLURAL.test(k) && known.get(base(k))?.plural))
    expect({ missing, wrongHolders, stray }).toEqual({ missing: [], wrongHolders: [], stray: [] })
  })
})
