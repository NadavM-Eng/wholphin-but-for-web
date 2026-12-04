// The phone's Back (Android button or gesture) closes what is open — the card menu, a dropdown, the slide-over
// drawer — instead of leaving the page under it (src/ui/lib/useCloseOnBack.ts). Chromium hands that Back to the
// newest CloseWatcher; headless Chromium has no Back button, so the test records the page's watchers and closes the
// newest one, which is what Android's Back does. The history is not touched: the URL and its length stay.
import type { Page } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    type W = { close(): void; destroy(): void }
    const Native = (window as unknown as { CloseWatcher?: new () => W }).CloseWatcher
    if (!Native) return
    const live: W[] = []
    class Recorded extends Native {
      constructor() {
        super()
        live.push(this)
      }
      override destroy() {
        live.splice(live.indexOf(this), 1)
        super.destroy()
      }
    }
    ;(window as unknown as { CloseWatcher: unknown }).CloseWatcher = Recorded
    ;(window as unknown as { __androidBack: () => boolean }).__androidBack = () => {
      const w = live.pop()
      w?.close()
      return !!w
    }
  })
})

const androidBack = (page: Page) => page.evaluate(() => (window as unknown as { __androidBack: () => boolean }).__androidBack())
const where = (page: Page) => page.evaluate(() => ({ path: location.pathname + location.search, len: history.length }))

test('phone Back closes the card menu and the drawer, and stays on the page', { tag: [TAG.phone] }, async ({ page, app }) => {
  await app.goto('/')
  await app.expectHome()
  const before = await where(page)

  // the card menu (the "More" button opens the same dialog as a long press)
  const card = app.homeRow('Recently added in Movies').locator('[data-home-pos]').first()
  await card.scrollIntoViewIfNeeded()
  await app.tap(card.locator('xpath=..').locator('[data-card-more]'))
  const menu = page.getByRole('dialog', { name: (await card.getAttribute('aria-label'))! })
  await expect(menu).toBeVisible()
  expect(await androidBack(page)).toBe(true)
  await expect(menu).toBeHidden()
  expect(await where(page)).toEqual(before)

  // the slide-over drawer
  await app.tap(page.getByRole('button', { name: 'Menu' }))
  const drawer = page.locator('[data-shell-drawer="sheet"]')
  await expect(drawer).toHaveAttribute('data-open', /.*/)
  expect(await androidBack(page)).toBe(true)
  await expect(drawer).not.toHaveAttribute('data-open')
  expect(await where(page)).toEqual(before)

  // with nothing open, Back is the browser's own again (no watcher is left behind)
  expect(await androidBack(page)).toBe(false)
})

test('phone Back closes a library sort dropdown and stays on the page', { tag: [TAG.phone] }, async ({ page, app, api }) => {
  const movies = (await api.userViews()).find((v) => v.Name === 'Movies' && v.CollectionType === 'movies')
  if (!movies) throw new Error('e2e: the test server has no "Movies" library')
  await app.goto(`/library/${movies.Id}?tab=library`)
  const before = await where(page)
  await app.tap(page.getByRole('button', { name: 'Name' }).first())
  const dropdown = page.getByRole('menu')
  await expect(dropdown).toBeVisible()
  expect(await androidBack(page)).toBe(true)
  await expect(dropdown).toBeHidden()
  expect(await where(page)).toEqual(before)
  expect(await androidBack(page)).toBe(false)
})
