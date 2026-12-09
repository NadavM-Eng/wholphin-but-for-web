// Phones: a dialog is a sheet along the bottom edge (full width, scrolling inside), and a detail page's action buttons
// show their labels under their icons. A desktop keeps the centred dialog and the icon-only buttons that reveal their
// label on hover / focus (src/ui/overlays/Dialog.module.css, src/ui/buttons/ExpandableButton.module.css).
import type { Locator, Page } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'
import type { JellyfinApi } from '../fixtures/api'

async function moviesLibrary(api: JellyfinApi) {
  const lib = (await api.userViews()).find((v) => v.Name === 'Movies' && v.CollectionType === 'movies')
  if (!lib) throw new Error('e2e: the test server has no "Movies" library')
  return lib
}

/** The open dialog's box and the window's size. */
async function dialogBox(page: Page) {
  const panel = page.getByRole('dialog').last()
  await expect(panel).toBeVisible()
  // the opening animation scales and slides the box: wait until it stands still
  await expect.poll(async () => panel.evaluate((el) => el.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0)
  const box = (await panel.boundingBox())!
  const win = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }))
  return { box, win, panel }
}

/** Each button of the detail page's action row with its icon's and its label's box and whether the label shows. */
function actionButtons(row: Locator) {
  return row.locator(':scope > button, :scope > a').evaluateAll((els) =>
    els.map((b) => {
      const reveal = b.querySelector(':scope > [aria-hidden]')!
      // the icon is the box just before the label
      const icon = reveal.previousElementSibling!.getBoundingClientRect()
      const label = reveal.getBoundingClientRect()
      return {
        name: b.getAttribute('aria-label') ?? '',
        labelShown: getComputedStyle(reveal).opacity === '1' && label.width > 8,
        labelBelowIcon: label.top >= icon.bottom - 1,
        width: b.getBoundingClientRect().width,
      }
    }),
  )
}

test('phone: a dialog is a full-width sheet on the bottom edge, below the top of the page; a tap above it closes it', { tag: [TAG.phone] }, async ({ page, app, api }) => {
  const lib = await moviesLibrary(api)
  await app.goto(`/library/${lib.Id}?tab=library`)
  await app.tap(page.getByRole('button', { name: 'View options' }).first())
  const { box, win, panel } = await dialogBox(page)
  expect(Math.abs(box.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(box.width - win.w)).toBeLessThanOrEqual(1)
  expect(Math.abs(box.y + box.height - win.h)).toBeLessThanOrEqual(1)
  // the top of the page stays in view above it: what does not fit scrolls inside the sheet
  expect(box.y).toBeGreaterThanOrEqual(23)
  expect(await panel.evaluate((el) => el.scrollHeight <= el.clientHeight + 1 || getComputedStyle(el).overflowY === 'auto')).toBe(true)
  // a tap on the dimmed page above it closes it
  await page.touchscreen.tap(win.w / 2, 8)
  await expect(panel).toBeHidden()
})

test('phone: the card menu is a sheet on the bottom edge', { tag: [TAG.phone] }, async ({ page, app }) => {
  await app.goto('/')
  await app.expectHome()
  const card = app.homeRow('Recently added in Movies').locator('[data-home-pos]').first()
  await card.scrollIntoViewIfNeeded()
  await app.tap(card.locator('xpath=..').locator('[data-card-more]'))
  const { box, win } = await dialogBox(page)
  expect(Math.abs(box.width - win.w)).toBeLessThanOrEqual(1)
  expect(Math.abs(box.y + box.height - win.h)).toBeLessThanOrEqual(1)
})

test('desktop: a dialog stays a centred box', { tag: [TAG.desktop] }, async ({ page, app, api }) => {
  const lib = await moviesLibrary(api)
  await app.goto(`/library/${lib.Id}?tab=library`)
  await page.getByRole('button', { name: 'View options' }).first().click()
  const { box, win } = await dialogBox(page)
  expect(box.width).toBeLessThan(win.w - 200)
  expect(win.h - (box.y + box.height)).toBeGreaterThan(40)
})

test('phone: every action button of a detail page shows its label under its icon', { tag: [TAG.phone] }, async ({ page, app, api }) => {
  const movie = await api.findMovie('Big Buck Bunny')
  await app.goto(`/item/${movie.Id}`)
  const row = page.locator('[data-play-buttons]').first()
  await expect(row).toBeVisible()
  const buttons = await actionButtons(row)
  expect(buttons.length).toBeGreaterThanOrEqual(3)
  for (const b of buttons) {
    expect(b.labelShown, `${b.name}: label shown`).toBe(true)
    expect(b.labelBelowIcon, `${b.name}: label under the icon`).toBe(true)
    expect(b.width, `${b.name}: finger-sized`).toBeGreaterThanOrEqual(44)
  }
})

test('desktop: the action buttons keep their icon-only look, the label opening on hover', { tag: [TAG.desktop] }, async ({ page, app, api }) => {
  const movie = await api.findMovie('Big Buck Bunny')
  await app.goto(`/item/${movie.Id}`)
  const row = page.locator('[data-play-buttons]').first()
  await expect(row).toBeVisible()
  // the last one (the first ones are Play / Resume / Restart, whose labels the TV shows too)
  const last = (await actionButtons(row)).pop()!
  expect(last.labelShown, `${last.name}: no label while not hovered`).toBe(false)
  expect(last.labelBelowIcon).toBe(false)
})
