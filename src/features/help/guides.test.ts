// The Help guides' data: every step has its sentence in English and Hebrew, every guide that opens has its pictures with a tap spot inside the picture, extra cards show only when they apply, and the crop keeps the spot in view.
import { describe, expect, it } from 'vitest'
import { GUIDES, guideById, guideReady, pictureLanguage, shotFor, visibleSteps } from './guides'
import manifest from './shots.gen.json'
import { cropFor } from './crop'
import en from './texts/en.json'
import he from './texts/he.json'

const enTexts = en as Record<string, string>
const heTexts = he as Record<string, string>
const shots = manifest as Record<string, Record<string, { file: string; width: number; height: number; spot: { x: number; y: number; w: number; h: number } | null }>>
const holders = (s: string) => [...new Set(s.match(/\{\{[^}]+\}\}|<\/?bdi>/g) ?? [])].sort()

describe('Help guides', () => {
  it('has a title and every sentence and label in English and Hebrew', () => {
    for (const g of GUIDES) {
      for (const key of [g.title, ...g.steps.flatMap((s) => [s.text, ...(s.label ? [s.label] : [])])]) {
        expect(enTexts[key], `en ${key}`).toBeTruthy()
        expect(heTexts[key], `he ${key}`).toBeTruthy()
      }
    }
  })

  it('has every English text in Hebrew with the same placeholders and <bdi> marks (plurals: one, two, other)', () => {
    for (const [key, text] of Object.entries(enTexts)) {
      expect(key.startsWith('web_help_'), key).toBe(true)
      const plural = /_(one|other)$/.test(key)
      const keys = plural ? ['_one', '_two', '_other'].map((x) => key.replace(/_(one|other)$/, x)) : [key]
      for (const k of keys) expect(heTexts[k], `he ${k}`).toBeTruthy()
      if (!plural) expect(holders(heTexts[key]!), key).toEqual(holders(text))
    }
  })

  it('opens a guide only when it waits for nothing and has its pictures, each spot inside its picture', () => {
    for (const g of GUIDES) {
      for (const lang of ['he', 'en']) {
        if (!guideReady(g, lang)) continue
        expect(g.waitsFor).toBeUndefined()
        const plang = pictureLanguage(g, lang)
        for (const s of g.steps) {
          const info = shots[plang]?.[s.shot]
          expect(info, `${plang} ${s.shot}`).toBeTruthy()
          const spot = info!.spot
          if (!spot) continue
          expect(spot.x).toBeGreaterThanOrEqual(0)
          expect(spot.y).toBeGreaterThanOrEqual(0)
          expect(spot.x + spot.w).toBeLessThanOrEqual(1.001)
          expect(spot.y + spot.h).toBeLessThanOrEqual(1.001)
          // the crop shows the whole spot
          const crop = cropFor(info!)
          expect(spot.y).toBeGreaterThanOrEqual(crop.top - 0.001)
          expect(spot.y + spot.h).toBeLessThanOrEqual(crop.top + crop.height + 0.001)
        }
      }
    }
  })

  it('shows extra cards only when they apply, and guide 6 in the other language', () => {
    const language = guideById('language')!
    expect(visibleSteps(language, { fromSignIn: false }).some((s) => s.when)).toBe(false)
    expect(visibleSteps(language, { fromSignIn: true })[0]!.when).toBe('fromSignIn')
    expect(pictureLanguage(language, 'he-IL')).toBe('en')
    expect(pictureLanguage(language, 'en')).toBe('he')
    expect(pictureLanguage(guideById('watch')!, 'he-IL')).toBe('he')
    // a guide that waits for a feature stays closed; the request guide has its pictures now
    expect(guideReady({ ...guideById('request')!, waitsFor: 'a feature' }, 'he')).toBe(false)
    expect(guideReady(guideById('request')!, 'he')).toBe(true)
  })

  it('finds a step picture in the asked language, else English', () => {
    const anyShot = Object.keys(shots.he ?? {})[0]
    if (anyShot) {
      expect(shotFor(anyShot, 'he-IL')?.lang).toBe('he')
      expect(shotFor(anyShot, 'fr')?.lang).toBe('en')
    }
    expect(shotFor('no-such-shot', 'he')).toBeNull()
    expect(guideById('nope')).toBeUndefined()
  })

  it('crops a tall picture to the frame around the spot, kept inside the picture', () => {
    const tall = { width: 780, height: 1688 }
    expect(cropFor({ ...tall, spot: null }).top).toBe(0)
    const mid = cropFor({ ...tall, spot: { x: 0, y: 0.5, w: 0.2, h: 0.1 } })
    expect(mid.top + mid.height / 2).toBeCloseTo(0.55, 5)
    const low = cropFor({ ...tall, spot: { x: 0, y: 0.95, w: 0.2, h: 0.04 } })
    expect(low.top + low.height).toBeCloseTo(1, 5)
  })
})
