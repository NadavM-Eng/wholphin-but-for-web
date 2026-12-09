// A title the server no longer has: the player says so within seconds, calmly, with Back (and "Request it" when opened from Request content) instead of spinning.
//
// A file deleted without a library scan leaves the item listed: the item and PlaybackInfo answer normally and only the
// file fails (the file itself 404, every HLS segment 500, as Jellyfin 10.11 answers). Those answers are reproduced
// in the browser, so no file is touched and nothing is transcoded; the PlaybackInfo calls are the only server work.
import type { Page } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'
import type { PageGuard } from '../fixtures/guard'

test.use({ channel: 'msedge' })
test.describe.configure({ mode: 'serial' })

const FILE_GONE = /\/Videos\/[0-9a-f]+\/stream\?static=true/i
// any media segment of a remux or transcode (fMP4 starts with the init segment -1.mp4), not the playlists
const SEGMENT = /\/hls1\/[^/?]+\/-?\d+\.(ts|mp4|m4s)(\?|$)/i

async function fileIsGone(page: Page, guard: PageGuard) {
  guard.allow(/http (404|500) GET .*\/Videos\/[0-9a-f-]+\/(stream$|hls1\/)/i, 'the test answers for a missing file')
  guard.allow(/Failed to load resource: the server responded with a status of (404|500)/, 'the test answers for a missing file')
  await page.route(FILE_GONE, (r) => r.fulfill({ status: 404, body: 'Error processing request.' }))
  await page.route(SEGMENT, (r) => r.fulfill({ status: 500, body: 'Error processing request.' }))
}

const notice = (page: Page) => page.locator('[data-player-error="unavailable"]')

/** The notice shows, in time, with no spinner left behind; Back is focused and leaves the player. */
async function expectNoticeThenBack(page: Page, startedAt: number, withinMs: number) {
  await expect(notice(page)).toBeVisible({ timeout: withinMs })
  expect(Date.now() - startedAt).toBeLessThan(withinMs)
  await expect(notice(page)).toContainText("No longer available")
  await expect(page.locator('[data-player-cover]')).toHaveCount(0)
  await expect(page.locator('[data-unavailable-back]')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).not.toHaveURL(/\/play\//)
}

test('a file gone from the server, played directly: the player says the title is not available within seconds', { tag: [TAG.writes] }, async ({ page, app, api, guard }) => {
  const item = await api.findMovie('VobSub Image Subtitles')
  await api.snapshot(item.Id)
  await fileIsGone(page, guard)
  let playbackInfo = 0
  page.on('request', (r) => {
    if (r.method() === 'POST' && /\/PlaybackInfo/i.test(r.url())) playbackInfo++
  })
  await app.goto('/')
  const t0 = Date.now()
  await page.goto(`/play/${item.Id}`)
  await expectNoticeThenBack(page, t0, 10_000)
  // the fallback ladder was not walked down: one PlaybackInfo, no transcode asked for
  expect(playbackInfo).toBe(1)
  await expect(page.locator('[data-unavailable-request]')).toHaveCount(0)
})

test('a file gone from the server, transcoded: the first failed segment is enough, no 30 s of retries', { tag: [TAG.writes] }, async ({ page, app, api, guard }) => {
  const item = await api.findMovie('VobSub Image Subtitles')
  await api.snapshot(item.Id)
  await fileIsGone(page, guard)
  await app.goto('/')
  const t0 = Date.now()
  await page.goto(`/play/${item.Id}?transcode=1`)
  await expectNoticeThenBack(page, t0, 10_000)
})

test('an item the server no longer has, opened from Request content: the notice offers to request it', { tag: [TAG.writes] }, async ({ page, app, guard }) => {
  guard.allow(/http 404 GET .*\/Items\/3f2b8c1e9d4a4b7f8e6c5d4a3b2c1d0e/i, 'the item does not exist on purpose')
  guard.allow(/Failed to load resource: the server responded with a status of 404/, 'the item does not exist on purpose')
  await app.goto('/')
  const t0 = Date.now()
  // a well-formed id the server does not have (Jellyfin answers 500, not 404, for the all-zero ids)
  await page.goto('/play/3f2b8c1e9d4a4b7f8e6c5d4a3b2c1d0e?req=movie:603')
  await expect(notice(page)).toBeVisible({ timeout: 10_000 })
  expect(Date.now() - t0).toBeLessThan(10_000)
  await expect(page.locator('[data-unavailable-request]')).toBeVisible()
  await expect(page.locator('[data-player-cover]')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(page).not.toHaveURL(/\/play\//)
})
