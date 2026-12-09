#!/usr/bin/env node
// Renders the app's icons (browser tab, home screen, web app manifest) from the app's logo artwork; no new artwork.
//
//   node tools/gen-icons.mjs           -> public/favicon.ico, public/icons/*.png
//
// The source is Wholphin's launcher foreground (src/ui/assets/app_logo_foreground.webp, an Android adaptive-icon
// layer: the logo sits in its middle two thirds) on Wholphin's launcher background colour #101010. Home-screen and
// manifest icons show the layer whole, as a launcher would; the small browser-tab icons zoom in so the logo fills them
// (at 16px the whole layer would leave a speck). Headless, muted Chromium draws them (tools/quiet-playwright.mjs).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LOGO = path.join(ROOT, 'src', 'ui', 'assets', 'app_logo_foreground.webp')
const OUT = path.join(ROOT, 'public')
const BACKGROUND = '#101010'

/** name, size in px, corner radius as a share of the size, zoom of the logo layer */
const ICONS = [
  // the web app manifest: "any" with rounded corners, "maskable" full bleed (the launcher cuts the shape)
  { file: 'icons/icon-192.png', size: 192, radius: 0.22, zoom: 1 },
  { file: 'icons/icon-512.png', size: 512, radius: 0.22, zoom: 1 },
  { file: 'icons/icon-maskable-512.png', size: 512, radius: 0, zoom: 1 },
  // iOS home screen: full bleed, iOS rounds the corners itself
  { file: 'icons/apple-touch-icon.png', size: 180, radius: 0, zoom: 1 },
  // the browser tab: the logo fills the square
  { file: 'icons/favicon-16.png', size: 16, radius: 0.2, zoom: FAV_ZOOM() },
  { file: 'icons/favicon-32.png', size: 32, radius: 0.2, zoom: FAV_ZOOM() },
  { file: 'icons/favicon-48.png', size: 48, radius: 0.2, zoom: FAV_ZOOM() },
]
function FAV_ZOOM() {
  return 1.55
}

/** A .ico holding PNG images (every current browser reads PNG entries). */
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length)
  head.writeUInt16LE(0, 0)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(pngs.length, 4)
  let offset = head.length
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i
    head.writeUInt8(size >= 256 ? 0 : size, e)
    head.writeUInt8(size >= 256 ? 0 : size, e + 1)
    head.writeUInt8(0, e + 2)
    head.writeUInt8(0, e + 3)
    head.writeUInt16LE(1, e + 4)
    head.writeUInt16LE(32, e + 6)
    head.writeUInt32LE(data.length, e + 8)
    head.writeUInt32LE(offset, e + 12)
    offset += data.length
  })
  return Buffer.concat([head, ...pngs.map((p) => p.data)])
}

const logo = `data:image/webp;base64,${fs.readFileSync(LOGO).toString('base64')}`
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] })
const page = await browser.newPage({ deviceScaleFactor: 1 })
const rendered = new Map()
for (const icon of ICONS) {
  await page.setViewportSize({ width: icon.size, height: icon.size })
  await page.setContent(
    `<html><body style="margin:0;background:transparent">` +
      `<div style="width:${icon.size}px;height:${icon.size}px;border-radius:${icon.radius * 100}%;overflow:hidden;` +
      `background:${BACKGROUND} url(${logo}) center/${icon.zoom * 100}% ${icon.zoom * 100}% no-repeat"></div></body></html>`,
  )
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())))
  const data = await page.screenshot({ omitBackground: true })
  fs.mkdirSync(path.dirname(path.join(OUT, icon.file)), { recursive: true })
  fs.writeFileSync(path.join(OUT, icon.file), data)
  rendered.set(icon.file, { size: icon.size, data })
  console.log(`[icons] ${icon.file} ${icon.size}px`)
}
await browser.close()

const favicons = ['icons/favicon-16.png', 'icons/favicon-32.png', 'icons/favicon-48.png'].map((f) => rendered.get(f))
fs.writeFileSync(path.join(OUT, 'favicon.ico'), ico(favicons))
console.log('[icons] favicon.ico (16, 32, 48)')
