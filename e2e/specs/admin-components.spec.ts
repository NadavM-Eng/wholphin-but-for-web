// The admin panel's shared pop-ups against the test server (components sheet K): no browser title bubble anywhere, our tooltip (0.3 s on hover, at once on keyboard focus, Escape), a row's ⋮ and right-click menus, a notice, and the dialog frame (× and Escape close it).
import type { Page } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'

const PAGES = ['/admin', '/admin/users', '/admin/devices', '/admin/activity', '/admin/libraries', '/admin/server', '/admin/playback', '/admin/playback/transcoding']

/** Elements that would show the browser's own tooltip (an iframe's title is its accessible name and shows none). */
const nativeTitles = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[title]:not(iframe), svg title')].map((el) => `${el.tagName.toLowerCase()} ${(el.getAttribute('title') ?? el.textContent ?? '').slice(0, 40)}`),
  )

test.describe('Admin pop-ups', () => {
  test('no page carries a browser title bubble', { tag: [TAG.admin] }, async ({ app, page }) => {
    for (const path of PAGES) {
      await app.goto(path)
      await expect(page.locator('[data-admin-layout]')).toBeVisible()
      expect(await nativeTitles(page), path).toEqual([])
    }
  })

  test('a tooltip shows after 0.3 s of hover, at once on keyboard focus, and Escape closes it', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/devices')
    const more = page.locator('[data-admin-row-more]').first()
    await expect(more).toBeVisible()
    const tip = page.locator('[data-admin-tip]')
    await more.hover()
    await expect(tip).toHaveCount(0)
    await expect(tip).toBeVisible({ timeout: 2000 })
    await expect(tip).toHaveText((await more.getAttribute('data-tip')) ?? '')
    // inside the window
    const box = (await tip.boundingBox())!
    const vw = page.viewportSize()!.width
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(vw)
    await page.keyboard.press('Escape')
    await expect(tip).toHaveCount(0)

    // keyboard focus: at once, and the anchor names it
    await page.mouse.move(0, 0)
    await more.focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect(tip).toBeVisible()
    await expect(more).toHaveAttribute('aria-describedby', /admin-tip/)
  })

  test('a row\'s ⋮ menu and its right-click menu: arrow keys, Escape gives focus back, danger last; Rename opens the dialog, × closes it', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/devices')
    const row = page.locator('[data-admin-device]').filter({ hasNot: page.getByText('This device', { exact: true }) }).first()
    const more = row.locator('[data-admin-row-more]')
    await more.click()
    const menu = page.locator('[data-admin-row-menu="more"]')
    await expect(menu).toBeVisible()
    const items = menu.locator('[data-admin-row-menu-item]')
    await expect(items.last()).toHaveAttribute('data-admin-row-menu-item', 'remove')
    await expect(items.first()).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(items.nth(1)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(more).toBeFocused()

    // right-click: the same items with their keys
    await row.locator('td').first().click({ button: 'right' })
    const context = page.locator('[data-admin-row-menu="context"]')
    await expect(context).toBeVisible()
    await expect(context.locator('[data-admin-row-menu-item="rename"]')).toContainText('F2')
    await context.locator('[data-admin-row-menu-item="rename"]').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.locator('[data-admin-dialog-close]').click()
    await expect(dialog).toHaveCount(0)

    // F2 on the row opens it too; Escape closes
    await row.locator('[data-admin-row-more]').focus()
    await page.keyboard.press('F2')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('copying a device id shows a notice at the bottom centre that closes with ×', { tag: [TAG.admin] }, async ({ app, page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await app.goto('/admin/devices')
    await page.locator('[data-admin-row-more]').first().click()
    await page.locator('[data-admin-row-menu-item="copy"]').click()
    const n = page.locator('[data-admin-notice]')
    await expect(n).toHaveCount(1)
    await expect(n).toHaveAttribute('data-admin-notice', 'ok')
    const box = (await n.boundingBox())!
    const vw = page.viewportSize()!.width
    expect(Math.abs(box.x + box.width / 2 - vw / 2)).toBeLessThan(4)
    await n.locator('[data-admin-notice-close]').click()
    await expect(n).toHaveCount(0)
  })
})
