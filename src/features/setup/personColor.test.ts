// Tests of the sign-in circle colours over many ids: stable per id, white letters at 4.5:1 or more, and at least 3:1 against every theme's background and surface.
import { describe, expect, it } from 'vitest'
import tokens from '../../../docs/spec/design-tokens.json'
import type { Rgb } from '../../ui/lib/idColor'
import { contrastRatio, LUMINANCE_MAX, LUMINANCE_MIN, personColor, relativeLuminance } from './personColor'

const WHITE: Rgb = { r: 255, g: 255, b: 255 }

/** Every theme's page background and surface, from the design tokens the theme CSS is generated from (a new theme is covered too). */
function themeBackgrounds(): Array<[string, Rgb]> {
  const themes = tokens.themes as Record<string, { tv: { dark: Record<string, string> } }>
  const out: Array<[string, Rgb]> = []
  for (const [name, theme] of Object.entries(themes)) {
    for (const role of ['background', 'surface']) {
      const hex = /^#([0-9a-fA-F]{6})$/.exec(theme.tv.dark[role] ?? '')?.[1]
      if (hex) out.push([`${name} ${role}`, { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16) }])
    }
  }
  return out
}

/** Deterministic ids: dashed and plain UUIDs from a small PRNG, plus names that are not UUIDs. */
function ids(n: number): string[] {
  let x = 0x2545f491
  const next = () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return x >>> 0
  }
  const hex = () => Array.from({ length: 4 }, () => next().toString(16).padStart(8, '0')).join('')
  const out: string[] = []
  for (let i = 0; i < n; i++) {
    const h = hex()
    out.push(i % 3 === 0 ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : h)
  }
  return out.concat(['Sam', 'Dana', 'נועה', 'a'.repeat(32), '0'.repeat(32), 'f'.repeat(32)])
}

describe('sign-in circle colours', () => {
  const backgrounds = themeBackgrounds()

  it('finds every theme in the tokens', () => {
    expect(backgrounds.length).toBeGreaterThanOrEqual(16)
  })

  it('keeps white letters readable and every circle clear of every background, for 5000 ids', () => {
    let worstText = Infinity
    let worstBg = Infinity
    for (const id of ids(5000)) {
      const c = personColor(id)
      const l = relativeLuminance(c)
      expect(l, id).toBeGreaterThanOrEqual(LUMINANCE_MIN)
      expect(l, id).toBeLessThanOrEqual(LUMINANCE_MAX)
      worstText = Math.min(worstText, contrastRatio(WHITE, c))
      for (const [, bg] of backgrounds) worstBg = Math.min(worstBg, contrastRatio(c, bg))
    }
    expect(worstText).toBeGreaterThanOrEqual(4.5)
    expect(worstBg).toBeGreaterThanOrEqual(3)
  })

  it('gives an id the same colour every time, and different ids a spread of hues', () => {
    const list = ids(400)
    expect(list.map(personColor)).toEqual(list.map(personColor))
    const hues = new Set(
      list.map((id) => {
        const { r, g, b } = personColor(id)
        return `${Math.sign(r - g)}${Math.sign(g - b)}${Math.sign(b - r)}`
      }),
    )
    expect(hues.size).toBeGreaterThanOrEqual(5)
  })
})
