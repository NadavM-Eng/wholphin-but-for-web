// The colour of a person's circle on the sign-in page: the same for an id every time (the upstream hash picks the hue), in a band where the white letter reads and the circle stands out from every dark theme.
import { javaStringHashCode, javaUuidHashCode, type Rgb } from '../../ui/lib/idColor'

/**
 * Relative luminance band of every circle. Above 0.175 the white letter falls under 4.5:1; under 0.14 the circle
 * falls under 3:1 (WCAG 1.4.11, shapes) against the lightest theme background (ORANGE #1C1715, luminance 0.0094).
 * Upstream's rememberIdColor is unbounded: some ids came out near black, others glaring (lead, 2026-12-08).
 */
export const LUMINANCE_MIN = 0.14
export const LUMINANCE_MAX = 0.175

function linear(v8: number): number {
  const c = v8 / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** WCAG relative luminance of an sRGB colour. */
export function relativeLuminance({ r, g, b }: Rgb): number {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/** WCAG contrast ratio of two colours (1 to 21). */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  const to8 = (v: number) => Math.round(Math.min(1, Math.max(0, v + m)) * 255)
  return { r: to8(r), g: to8(g), b: to8(b) }
}

/**
 * The circle colour for a Jellyfin user id. The hue is upstream's (rememberIdColor: hash mod 360), so a person keeps
 * roughly the colour the TV app gives them; saturation (36 to 51%) and luminance (inside the band) vary a little by id.
 */
export function personColor(id: string): Rgb {
  const hash = javaUuidHashCode(id) ?? javaStringHashCode(id)
  const hue = ((hash % 360) + 360) % 360
  const u = hash >>> 0
  const saturation = 0.36 + (Math.floor(u / 360) % 4) * 0.05
  const margin = 0.006
  const span = LUMINANCE_MAX - LUMINANCE_MIN - 2 * margin
  const target = LUMINANCE_MIN + margin + ((Math.floor(u / 1440) % 5) / 4) * span
  // Luminance only grows with HSL lightness at a fixed hue and saturation: find the lightness that meets the target.
  let lo = 0
  let hi = 1
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (relativeLuminance(hslToRgb(hue, saturation, mid)) < target) lo = mid
    else hi = mid
  }
  return hslToRgb(hue, saturation, (lo + hi) / 2)
}

export function personColorCss(id: string | null | undefined): string {
  if (!id) return 'var(--c-surface-variant)'
  const { r, g, b } = personColor(id)
  return `rgb(${r} ${g} ${b})`
}
