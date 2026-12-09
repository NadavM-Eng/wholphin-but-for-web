// Tests of the settings layers: document reading, per-key merging and which layer wins.
import { describe, expect, it } from 'vitest'
import { applyMineOps, cleanDefaults, parseManagedDoc, parseMineDoc, resolveKey, settleMigrated, type Layers } from './layers'
import { HEBREW_VIEWERS } from './presets'
import { PREFERENCE_DEFAULTS } from '../../stores/preferences.gen'
import { cleanJellyfinFields, cleanPortablePrefs, isPortableKey, validPrefValue } from './values'

const L = (p: Partial<Layers>): Layers => ({ mine: {}, managed: {}, defaults: {}, ...p })

describe('values', () => {
  it('accepts only portable keys with values of the right shape', () => {
    expect(isPortableKey('themeColors')).toBe(true)
    expect(isPortableKey('maxBitrate')).toBe(false)
    expect(isPortableKey('__proto__')).toBe(false)
    expect(validPrefValue('themeColors', 'GREEN')).toBe(true)
    expect(validPrefValue('themeColors', 'PINK')).toBe(false)
    expect(validPrefValue('skipForward', 30000)).toBe(true)
    expect(validPrefValue('skipForward', '30000')).toBe(false)
    expect(validPrefValue('skipForward', 1.5)).toBe(false)
    expect(validPrefValue('showClock', 1)).toBe(false)
    expect(validPrefValue('displayToggles', ['OFFICIAL_RATING'])).toBe(true)
    expect(validPrefValue('displayToggles', ['OFFICIAL_RATING', 'OFFICIAL_RATING'])).toBe(false)
    expect(validPrefValue('displayToggles', ['NOPE'])).toBe(false)
    expect(validPrefValue('userInterfaceLanguage', null)).toBe(true)
    expect(validPrefValue('userInterfaceLanguage', 'pt-BR')).toBe(true)
    expect(validPrefValue('userInterfaceLanguage', '<script>')).toBe(false)
    expect(validPrefValue('preferredSubtitleLang', 'heb')).toBe(true)
    expect(validPrefValue('preferredSubtitleLang', 'x'.repeat(65))).toBe(false)
    expect(validPrefValue('preferredSubtitleLang', 'a\nb')).toBe(false)
  })

  it('every built-in default is a valid value; numbers stay within the slider range', () => {
    for (const k of Object.keys(PREFERENCE_DEFAULTS)) {
      if (isPortableKey(k)) expect(validPrefValue(k, PREFERENCE_DEFAULTS[k as keyof typeof PREFERENCE_DEFAULTS]), k).toBe(true)
    }
    expect(validPrefValue('skipForward', 300_000)).toBe(true)
    expect(validPrefValue('skipForward', 301_000)).toBe(false)
    expect(validPrefValue('skipForward', 1000)).toBe(false)
    expect(validPrefValue('subFontSize', 500)).toBe(false)
    expect(validPrefValue('maxDaysNextUp', -1)).toBe(true)
    expect(validPrefValue('maxDaysNextUp', 12345)).toBe(false)
    expect(validPrefValue('preferredAudioLang', '_any-language')).toBe(true)
    expect(validPrefValue('preferredAudioLang', 'https://x')).toBe(false)
    expect(validPrefValue('subFontColor', '#FFFFFF')).toBe(true)
    expect(validPrefValue('subFontColor', '#123456')).toBe(false)
  })

  it('cleans preset parts', () => {
    expect(cleanPortablePrefs({ themeColors: 'RED', maxBitrate: 1, nope: 1, showClock: 'yes' })).toEqual({ themeColors: 'RED' })
    expect(cleanJellyfinFields({ SubtitleMode: 'Always', SubtitleLanguagePreference: 'heb', AudioLanguagePreference: 'Hebrew', Policy: {} })).toEqual({
      SubtitleMode: 'Always',
      SubtitleLanguagePreference: 'heb',
    })
  })

  it('the Hebrew viewers preset is valid as written', () => {
    expect(cleanPortablePrefs(HEBREW_VIEWERS.prefs)).toEqual(HEBREW_VIEWERS.prefs)
    expect(cleanJellyfinFields(HEBREW_VIEWERS.jellyfin)).toEqual(HEBREW_VIEWERS.jellyfin)
  })
})

describe('documents', () => {
  it('drops broken entries, device-only keys and bad times', () => {
    const doc = parseMineDoc(
      JSON.stringify({
        v: 1,
        values: { themeColors: { v: 'GREEN', at: 5 }, maxBitrate: { v: 1, at: 5 }, showClock: { v: false }, skipBack: { v: 'x', at: 5 } },
      }),
    )
    expect(doc.values).toEqual({ themeColors: { v: 'GREEN', at: 5 } })
    expect(parseMineDoc('not json').values).toEqual({})
    expect(parseMineDoc(null).values).toEqual({})
  })

  it('reads the managed document with who set it and the presets', () => {
    const doc = parseManagedDoc(JSON.stringify({ v: 1, values: { themeColors: { v: 'RED', at: 7, by: 'preset:hebrew' } }, presets: ['hebrew', 'Bad Id'] }))
    expect(doc.values.themeColors).toEqual({ v: 'RED', at: 7, by: 'preset:hebrew' })
    expect(doc.presets).toEqual(['hebrew'])
  })

  it('a future time counts as now; an oversized document is ignored (security review)', () => {
    const now = 1_700_000_000_000
    const soon = parseMineDoc(JSON.stringify({ v: 1, values: { themeColors: { v: 'GREEN', at: now + 3_600_000 } } }), now)
    expect(soon.values.themeColors.at).toBe(now)
    // more than a day ahead: not believed, so it cannot win for ever
    expect(parseMineDoc(JSON.stringify({ v: 1, values: { themeColors: { v: 'GREEN', at: 9e14 } } }), now).values).toEqual({})
    const big = JSON.stringify({ v: 1, values: { themeColors: { v: 'GREEN', at: 5 } }, pad: 'x'.repeat(70_000) })
    expect(parseMineDoc(big).values).toEqual({})
    expect(parseManagedDoc(JSON.stringify({ v: 1, values: { showClock: { v: false, at: 5, by: '<b>you</b>' } } })).values.showClock.by).toBe('admin')
  })

  it('cleans defaults', () => {
    expect(cleanDefaults({ themeColors: { v: 'BLUE', at: 3, everyone: 'yes' }, decodeAv1: { v: true, at: 3, everyone: true } })).toEqual({
      themeColors: { v: 'BLUE', at: 3, everyone: false },
    })
  })
})

describe('merging a device change', () => {
  it('a later choice wins key by key; an older change does not undo a newer one', () => {
    const server = { v: 1 as const, values: { themeColors: { v: 'GREEN', at: 20 }, showClock: { v: false, at: 5 } } }
    const out = applyMineOps(server, [
      { key: 'themeColors', at: 10, set: 'RED' },
      { key: 'showClock', at: 15, remove: true },
      { key: 'showLogos', at: 15, set: false },
    ])
    expect(out.values).toEqual({ themeColors: { v: 'GREEN', at: 20 }, showLogos: { v: false, at: 15 } })
  })

  it('on equal times what is there stays', () => {
    const server = { v: 1 as const, values: { themeColors: { v: 'GREEN', at: 1000 } } }
    expect(applyMineOps(server, [{ key: 'themeColors', at: 1000, set: 'RED' }]).values.themeColors.v).toBe('GREEN')
  })

  it("old browser values never overwrite the account and are never lost: a different one stays on this device", () => {
    const account = { v: 1 as const, values: { themeColors: { v: 'GREEN', at: 5000 }, showClock: { v: false, at: 1000 } } }
    const ops = [
      { key: 'themeColors', at: 1000, set: 'RED' },
      { key: 'showClock', at: 1000, set: false },
      { key: 'showLogos', at: 1000, set: false },
      { key: 'skipForward', at: 9000, set: 20000 },
    ]
    const s = settleMigrated(account, ops, 1000)
    expect(s.pins).toEqual({ themeColors: 'RED' })
    expect(s.ops.map((o) => o.key)).toEqual(['showLogos', 'skipForward'])
    expect(applyMineOps(account, s.ops).values).toMatchObject({ themeColors: { v: 'GREEN' }, showLogos: { v: false, at: 1000 }, skipForward: { v: 20000 } })
  })

  it('ignores invalid values', () => {
    expect(applyMineOps({ v: 1, values: {} }, [{ key: 'themeColors', at: 1, set: 'PINK' }]).values).toEqual({})
  })
})

describe('which value a person sees', () => {
  it('built-in when nothing is set', () => {
    expect(resolveKey('themeColors', L({}))).toBeNull()
  })

  it('a default for people who never chose stays under their own choice, whatever its time', () => {
    const layers = L({ mine: { themeColors: { v: 'GREEN', at: 1 } }, defaults: { themeColors: { v: 'BLUE', at: 99, everyone: false } } })
    expect(resolveKey('themeColors', layers)).toMatchObject({ value: 'GREEN', source: 'mine' })
    expect(resolveKey('themeColors', L({ defaults: layers.defaults }))).toMatchObject({ value: 'BLUE', source: 'default' })
  })

  it('a default for everyone wins over older choices, and a later choice wins over it', () => {
    const defaults = { themeColors: { v: 'BLUE', at: 50, everyone: true } }
    expect(resolveKey('themeColors', L({ mine: { themeColors: { v: 'GREEN', at: 10 } }, defaults }))).toMatchObject({ value: 'BLUE', source: 'default' })
    expect(resolveKey('themeColors', L({ mine: { themeColors: { v: 'GREEN', at: 60 } }, defaults }))).toMatchObject({ value: 'GREEN', source: 'mine' })
  })

  it('the administrator setting one person wins over their older choice; their later choice wins again', () => {
    const managed = { themeColors: { v: 'RED', at: 50, by: 'admin' } }
    expect(resolveKey('themeColors', L({ mine: { themeColors: { v: 'GREEN', at: 10 } }, managed }))).toMatchObject({ value: 'RED', source: 'admin', by: 'admin' })
    expect(resolveKey('themeColors', L({ mine: { themeColors: { v: 'GREEN', at: 60 } }, managed }))).toMatchObject({ value: 'GREEN', source: 'mine' })
  })

  it('on equal times the administrator wins', () => {
    expect(
      resolveKey('themeColors', L({ mine: { themeColors: { v: 'GREEN', at: 5 } }, managed: { themeColors: { v: 'RED', at: 5, by: 'admin' } } })),
    ).toMatchObject({ source: 'admin' })
  })

  it('a value set for one person beats a default for people who never chose', () => {
    expect(
      resolveKey('themeColors', L({ managed: { themeColors: { v: 'RED', at: 5, by: 'admin' } }, defaults: { themeColors: { v: 'BLUE', at: 9, everyone: false } } })),
    ).toMatchObject({ value: 'RED', source: 'admin' })
  })
})
