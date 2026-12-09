// Tests of the admin side of default settings: grouping, values in words, changes to one person's documents, and what a preset would change.
import { describe, expect, it } from 'vitest'
import { parseManagedDoc, parseMineDoc } from '../../../api/settingsCatalog/layers'
import { HEBREW_VIEWERS } from '../../../api/settingsCatalog/presets'
import {
  applyPersonDraft,
  applyPresetJellyfin,
  applyPresetManaged,
  personLayers,
  personValue,
  personValueWithoutYours,
  portableGroups,
  presetChanges,
  removeManaged,
  removeMine,
  setManaged,
  valueText,
  type SettingDesc,
} from './settingsModel'
import type { Translate } from '../../settings/prefModel'

const t = ((k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k)) as unknown as Translate
const desc = (key: string): SettingDesc => portableGroups().flatMap((g) => g.settings).find((s) => s.key === key)!

describe('settings the panel can set', () => {
  it('lists only portable keys, grouped, each once', () => {
    const all = portableGroups().flatMap((g) => g.settings.map((s) => s.key))
    expect(all).toContain('themeColors')
    expect(all).toContain('subtitleMode')
    expect(all).not.toContain('maxBitrate')
    expect(all).not.toContain('searchExcludedTypes')
    expect(new Set(all).size).toBe(all.length)
  })

  it('says values in words', () => {
    expect(valueText(desc('themeColors'), 'GREEN', { t })).toMatch(/green/i)
    expect(valueText(desc('showClock'), true, { t })).toBe('enabled')
    expect(valueText(desc('skipForward'), 30000, { t })).toBe('seconds:{"count":30}')
    expect(valueText(desc('userInterfaceLanguage'), null, { t })).toBe('web_admin_settings_device_language')
    expect(valueText(desc('userInterfaceLanguage'), 'he', { t, localeName: () => 'עברית' })).toBe('עברית')
    expect(valueText(desc('preferredSubtitleLang'), '', { t })).toBe('web_admin_settings_use_profile')
    expect(valueText(desc('preferredSubtitleLang'), 'heb', { t, languageName: () => 'Hebrew' })).toBe('Hebrew')
    expect(valueText(desc('displayToggles'), [], { t })).toBe('web_admin_settings_none')
  })
})

describe("one person's documents", () => {
  it("applies the page's waiting changes in one write; back to their own shows their choice again", () => {
    const start = setManaged(null, 'showClock', false, 1)
    const json = applyPersonDraft(start, { themeColors: { kind: 'set', value: 'RED' }, showClock: { kind: 'back' } }, 50)
    expect(parseManagedDoc(json).values).toEqual({ themeColors: { v: 'RED', at: 50, by: 'admin' } })
    const layers = personLayers({ mine: { v: 1, values: { showClock: { v: true, at: 0.5 } } }, managed: parseManagedDoc(start) }, {})
    expect(personValue('showClock', layers)).toMatchObject({ value: false, source: 'admin' })
    expect(personValueWithoutYours('showClock', layers)).toMatchObject({ value: true, source: 'mine' })
  })

  it('sets and takes back a value', () => {
    const json = setManaged(null, 'themeColors', 'RED', 50)
    expect(parseManagedDoc(json).values.themeColors).toEqual({ v: 'RED', at: 50, by: 'admin' })
    expect(parseManagedDoc(removeManaged(json, 'themeColors')).values).toEqual({})
  })

  it("forgets the person's own choice", () => {
    const mine = JSON.stringify({ v: 1, values: { themeColors: { v: 'GREEN', at: 5 }, showClock: { v: false, at: 5 } } })
    expect(parseMineDoc(removeMine(mine, 'themeColors', 10)).values).toEqual({ showClock: { v: false, at: 5 } })
  })

  it('applies a preset: app values marked with the preset, the Jellyfin fields set, other fields kept', () => {
    const json = applyPresetManaged(setManaged(null, 'showClock', false, 1), HEBREW_VIEWERS, 99)
    const doc = parseManagedDoc(json)
    expect(doc.values.userInterfaceLanguage).toEqual({ v: 'he', at: 99, by: 'preset:hebrew' })
    expect(doc.values.showClock).toEqual({ v: false, at: 1, by: 'admin' })
    expect(doc.presets).toEqual(['hebrew'])
    expect(parseManagedDoc(applyPresetManaged(json, HEBREW_VIEWERS, 100)).presets).toEqual(['hebrew'])
    const cfg = applyPresetJellyfin({ SubtitleMode: 'Default', HidePlayedInLatest: false }, HEBREW_VIEWERS.jellyfin)
    expect(cfg).toMatchObject({ SubtitleMode: 'Always', SubtitleLanguagePreference: 'heb', AudioLanguagePreference: '', HidePlayedInLatest: false })
  })

  it('changes only the preset fields of the Jellyfin configuration; every other field round-trips (security review C2)', () => {
    const full = {
      AudioLanguagePreference: 'eng',
      PlayDefaultAudioTrack: false,
      SubtitleLanguagePreference: 'eng',
      DisplayMissingEpisodes: true,
      GroupedFolders: ['g1'],
      SubtitleMode: 'Smart' as const,
      DisplayCollectionsView: true,
      EnableLocalPassword: true,
      OrderedViews: ['v1', 'v2'],
      LatestItemsExcludes: ['l1'],
      MyMediaExcludes: ['m1'],
      HidePlayedInLatest: false,
      RememberAudioSelections: false,
      RememberSubtitleSelections: false,
      EnableNextEpisodeAutoPlay: false,
      CastReceiverId: 'cast-1',
    }
    const out = applyPresetJellyfin(full, HEBREW_VIEWERS.jellyfin)
    const changed = Object.keys(full).filter((k) => JSON.stringify(out[k as keyof typeof out]) !== JSON.stringify(full[k as keyof typeof full]))
    expect(changed.sort()).toEqual(['AudioLanguagePreference', 'PlayDefaultAudioTrack', 'SubtitleLanguagePreference', 'SubtitleMode'])
    expect(Object.keys(out).sort()).toEqual(Object.keys(full).sort())
    // a slip that passes more than the seven fields changes nothing else (F2)
    const slip = applyPresetJellyfin(full, { SubtitleMode: 'None', EnableLocalPassword: false, OrderedViews: [] } as never)
    expect(slip).toEqual({ ...full, SubtitleMode: 'None' })
  })

  it("refuses a value the person's app would drop", () => {
    expect(() => setManaged(null, 'themeColors', 'PINK', 1)).toThrow()
    expect(() => setManaged(null, 'maxBitrate', 1, 1)).toThrow()
  })

  it('lists what a preset would change, leaving out what is already so', () => {
    const layers = personLayers({ mine: { v: 1, values: { userInterfaceLanguage: { v: 'he', at: 5 } } }, managed: { v: 1, values: {}, presets: [] } }, {})
    const changes = presetChanges(HEBREW_VIEWERS, layers, { SubtitleMode: 'Default', SubtitleLanguagePreference: 'heb' })
    expect(changes.map((c) => c.key)).toEqual(['SubtitleMode', 'PlayDefaultAudioTrack'])
    expect(personValue('userInterfaceLanguage', layers)).toMatchObject({ value: 'he', source: 'mine' })
    expect(personValue('themeColors', layers)).toMatchObject({ value: 'PURPLE', source: 'builtin' })
  })
})
