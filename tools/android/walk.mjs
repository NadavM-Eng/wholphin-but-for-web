#!/usr/bin/env node
// Photographs the main screens of the app in portrait on the phone emulator (sign-in, Home, a library, a detail page, the player with its controls, Settings) so a later change can be compared; a tool, not part of CI.
//
//   node tools/android/emulator.mjs start          (once; no window, no sound)
//   npx vite --host 127.0.0.1 --port 5173          (the dev server; Vite's default `localhost` is IPv6 only here)
//   node tools/android/walk.mjs [label]            -> shots/out/android/walk-<label>/*.png  (default label: date)
//
// Signs in to the throwaway test server through the dev-only /dev/login?server=test route (credentials stay in
// the dev server). Plays a few seconds of one film, then leaves the player.
import { Phone, sleep } from './phone.mjs'

const label = process.argv[2] ?? new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
const APP = process.env.ANDROID_APP_URL ?? 'http://localhost:5173'
const dir = `walk-${label}/`
const phone = await Phone.connect()
const page = () => phone.page
const done = []

async function shot(name) {
  await phone.settle(600)
  await page().waitForFunction(() => [...document.images].filter((i) => i.getBoundingClientRect().top < innerHeight).every((i) => i.complete), null, { timeout: 8000 }).catch(() => {})
  const f = await phone.facts()
  done.push(`${name.padEnd(16)} ${f.url}${f.hOverflow ? `  (sideways overflow ${f.hOverflow}px)` : ''}`)
  phone.shot(dir + name)
}

async function step(name, fn) {
  try { await fn() } catch (e) { done.push(`${name.padEnd(16)} FAILED: ${String(e.message).split('\n')[0]}`) }
}

await phone.rotate(false)
await step('signin', async () => {
  await phone.goto(`${APP}/setup/servers`)
  await shot('01-signin')
})
await step('home', async () => {
  await phone.goto(`${APP}/dev/login?server=test`)
  await page().waitForURL((u) => u.pathname === '/', { timeout: 30000 })
  await shot('02-home')
})
await step('library', async () => {
  await phone.tap(page().getByRole('button', { name: 'Menu' }))
  await sleep(600)
  const entries = page().locator('[data-shell-drawer] [data-drawer-id^="s_"]')
  const movies = entries.filter({ hasText: /\bMovies\b/ })
  await phone.tap((await movies.count()) ? movies.first() : entries.first())
  await sleep(1200)
  const libraryTab = page().getByRole('tab', { name: 'Library' })
  if (await libraryTab.count()) { await phone.tap(libraryTab); await sleep(1000) }
  await shot('03-library')
})
await step('detail', async () => {
  await phone.tap(page().locator('[data-grid-index] [data-card-surface], [data-card-surface]').first())
  await sleep(1500)
  await shot('04-detail')
})
await step('player', async () => {
  await phone.tap(page().getByRole('button', { name: /^(Play|Resume)/ }).first())
  await page().waitForURL((u) => u.pathname.startsWith('/play'), { timeout: 15000 })
  await sleep(4000)
  const m = await phone.metrics()
  if (!(await page().locator('[data-player-strip]').count())) await phone.tapAt(m.iw / 2, m.ih / 3)
  await sleep(700)
  await shot('05-player')
  await phone.back() // leave the player: the session stops and the server stops streaming
  await sleep(1500)
})
await step('settings', async () => {
  await phone.goto(`${APP}/settings`)
  await shot('06-settings')
})

await phone.close()
console.log(`[android] walk "${label}" -> shots/out/android/${dir}`)
for (const d of done) console.log('  ' + d)
