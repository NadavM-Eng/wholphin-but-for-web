// The player on a touch screen: a single tap shows / hides the controls, a double tap on the left or right third
// skips (and does nothing else), a double tap in the middle third is fullscreen (and does not skip). Found on a
// phone: Chrome sends a dblclick for a double tap, which also reached the mouse's double click (fullscreen).
// A swipe is no tap. Desktop: Escape closes a player sheet once (its CloseWatcher does not act as well).
// Real codecs (headless, muted Edge); a few seconds of one film; the played item is snapshotted and restored.
import type { Page } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'

test.use({ channel: 'msedge' })

/** Two finger taps 120 ms apart at a share of the picture's width, through Chrome's touch input. */
async function doubleTap(page: Page, xShare: number) {
  const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }))
  const p = { x: Math.round(w * xShare), y: Math.round(h * 0.4) }
  await page.touchscreen.tap(p.x, p.y)
  await page.waitForTimeout(120) // the gesture under test is a timed one
  await page.touchscreen.tap(p.x, p.y)
}

const state = (page: Page) =>
  page.evaluate(() => ({ t: document.querySelector('video')?.currentTime ?? 0, fs: !!document.fullscreenElement }))

test('touch: a double tap on a side skips without fullscreen, one in the middle is fullscreen without a skip', { tag: [TAG.phone] }, async ({ page, app, api }) => {
  const item = await api.findMovie('Big Buck Bunny')
  await api.snapshot(item.Id)
  await app.goto(`/item/${item.Id}`)
  await app.tap(page.getByRole('button', { name: /^(Play|Resume)/ }).first())
  await page.waitForFunction(() => {
    const v = document.querySelector('video')
    return !!v && v.readyState >= 2 && v.currentTime > 0.5
  }, null, { timeout: 30_000 })

  // right third: skip forward only
  const before = await state(page)
  await doubleTap(page, 0.85)
  await expect.poll(async () => (await state(page)).t - before.t, { timeout: 10_000 }).toBeGreaterThan(20)
  await page.waitForTimeout(500) // a stray dblclick would toggle fullscreen within this
  expect((await state(page)).fs).toBe(false)

  // middle third: fullscreen only
  const mid = await state(page)
  await doubleTap(page, 0.5)
  await expect.poll(async () => (await state(page)).fs, { timeout: 5_000 }).toBe(true)
  expect((await state(page)).t - mid.t).toBeLessThan(5)
  await page.evaluate(() => document.exitFullscreen())

  // a single tap still shows the controls (after the double-tap wait)
  await page.waitForTimeout(400)
  const strip = page.locator('[data-player-strip]')
  if (await strip.isVisible()) {
    await page.touchscreen.tap(200, 300)
    await expect(strip).toBeHidden()
  }
  await page.touchscreen.tap(200, 300)
  await expect(strip).toBeVisible()

  // a swipe on the picture is no tap: the controls stay as they are
  await app.touchDrag({ x: 80, y: 300 }, { x: 260, y: 320 }, { steps: 10 })
  await page.waitForTimeout(600) // a tap would toggle the controls within this
  // once (full run, 2026-12-08) the page left the player right as this swipe ended; not reproduced since: say so if it recurs
  await expect(page, 'the swipe left the player').toHaveURL(/\/play\//, { timeout: 1 })
  await expect(strip).toBeVisible()

  const stopped = page.waitForRequest((r) => /\/Sessions\/Playing\/Stopped/.test(r.url()), { timeout: 20_000 })
  await page.goBack()
  await expect(page).not.toHaveURL(/\/play\//)
  await (await stopped).response()
})

test('desktop: Escape closes an open player sheet once: the sheet closes and the player and its controls stay', { tag: [TAG.writes] }, async ({ page, app, api }) => {
  // Chromium also sends a close request to the sheet's CloseWatcher (src/ui/lib/useCloseOnBack.ts) for Escape; it
  // must not act a second time (that would hide the controls or leave the player)
  const item = await api.findMovie('Big Buck Bunny')
  await api.snapshot(item.Id)
  await app.goto('/')
  await app.setPreference('controllerTimeout', 15_000)
  await page.goto(`/play/${item.Id}?t=5000`)
  await page.waitForFunction(() => {
    const v = document.querySelector('video')
    return !!v && v.readyState >= 2 && v.currentTime > 5.3
  }, null, { timeout: 30_000 })
  const strip = page.locator('[data-player-strip]')
  const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }))
  await page.mouse.move(w * 0.3, h * 0.45)
  await page.mouse.move(w * 0.3 + 12, h * 0.45 + 12)
  await expect(strip).toBeVisible()
  await page.locator('[data-player-button="settings"]').click()
  const sheet = page.locator('[data-player-sheet] [role="dialog"]')
  await expect(sheet).toBeVisible()
  expect(await page.evaluate(() => 'CloseWatcher' in window), 'this Chromium has CloseWatcher').toBe(true)

  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await page.waitForTimeout(400) // a second close would act within this
  await expect(page).toHaveURL(/\/play\//)
  await expect(strip).toBeVisible()

  // the next Escape is the player's own again: it hides the controls
  await page.keyboard.press('Escape')
  await expect(strip).toBeHidden()

  // leave the player the keyboard's way (Escape with the controls hidden is Back) and wait for its Stopped report
  const stopped = page.waitForRequest((r) => /\/Sessions\/Playing\/Stopped/.test(r.url()), { timeout: 20_000 })
  for (let i = 0; i < 8 && new URL(page.url()).pathname.startsWith('/play'); i++) await page.keyboard.press('Escape')
  await expect(page).not.toHaveURL(/\/play\//)
  await (await stopped).response()
})
