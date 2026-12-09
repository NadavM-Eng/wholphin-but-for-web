// Checks the installable web app's manifest (public/manifest.webmanifest), the browser-tab icons and the home-screen icons against their files, index.html and the Purple theme.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(join(root, 'public', 'manifest.webmanifest'), 'utf8')) as {
  name: string
  short_name: string
  start_url: string
  display: string
  theme_color: string
  background_color: string
  icons: Array<{ src: string; sizes: string; type: string; purpose: string }>
}

/** Width and height from a PNG's IHDR chunk. */
function pngSize(file: string): [number, number] {
  const b = readFileSync(file)
  expect(b.subarray(1, 4).toString('latin1')).toBe('PNG')
  return [b.readUInt32BE(16), b.readUInt32BE(20)]
}

describe('web app manifest', () => {
  it('opens the app at / without the address bar', () => {
    expect(manifest.name).toBe('Wholphin Web')
    expect(manifest.short_name.length).toBeLessThanOrEqual(12)
    expect(manifest.start_url).toBe('/')
    expect(manifest.display).toBe('standalone')
  })

  it('names icon files that exist at their stated sizes, with 192 and 512 and a maskable one', () => {
    for (const icon of manifest.icons) {
      const [w, h] = pngSize(join(root, 'public', icon.src))
      expect(`${w}x${h}`).toBe(icon.sizes)
      expect(icon.type).toBe('image/png')
    }
    const sizes = manifest.icons.filter((i) => i.purpose === 'any').map((i) => i.sizes)
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']))
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true)
  })

  it('uses the Purple theme background, and index.html links it with the same theme colour', () => {
    const tokens = readFileSync(join(root, 'src', 'theme', 'tokens.css'), 'utf8')
    const purple = tokens.slice(tokens.indexOf("[data-theme='PURPLE']"))
    const bg = /--c-background:\s*(#[0-9A-Fa-f]{6})/.exec(purple)?.[1]
    expect(bg?.toUpperCase()).toBe(manifest.background_color.toUpperCase())
    expect(manifest.theme_color.toUpperCase()).toBe(manifest.background_color.toUpperCase())
    const html = readFileSync(join(root, 'index.html'), 'utf8')
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />')
    expect(html).toContain(`<meta name="theme-color" content="${manifest.theme_color}" />`)
    expect(pngSize(join(root, 'public', /apple-touch-icon" href="([^"]+)"/.exec(html)![1]))).toEqual([180, 180])
  })
})

describe('browser-tab icons', () => {
  it('index.html links the 16 and 32px PNG favicons, which exist at those sizes; the Vite template logo is gone', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8')
    for (const size of [16, 32]) {
      const href = new RegExp(`<link rel="icon" type="image/png" sizes="${size}x${size}" href="([^"]+)" />`).exec(html)?.[1]
      expect(href, `${size}px favicon link`).toBeTruthy()
      expect(pngSize(join(root, 'public', href!))).toEqual([size, size])
    }
    expect(html).not.toContain('favicon.svg')
  })

  it('/favicon.ico holds 16, 32 and 48px PNG images', () => {
    const b = readFileSync(join(root, 'public', 'favicon.ico'))
    expect([b.readUInt16LE(0), b.readUInt16LE(2)]).toEqual([0, 1])
    const count = b.readUInt16LE(4)
    const sizes: number[] = []
    for (let i = 0; i < count; i++) {
      const e = 6 + 16 * i
      const len = b.readUInt32LE(e + 8)
      const off = b.readUInt32LE(e + 12)
      expect(b.subarray(off + 1, off + 4).toString('latin1'), `entry ${i} is a PNG`).toBe('PNG')
      expect(off + len).toBeLessThanOrEqual(b.length)
      sizes.push(b.readUInt8(e))
    }
    expect(sizes).toEqual([16, 32, 48])
  })
})
