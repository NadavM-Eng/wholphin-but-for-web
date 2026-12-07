// The admin sub-screens of group 2 against the test server (boards S-Overview-Users, S-Server-Libraries, S-Devices-Playback): the custom date range, and the dialogs that changed shape; nothing on the server changes unless a test says so.
import { TAG, expect, test } from '../fixtures'

test.describe('Custom date range', () => {
  test('"Custom range…" opens our picker: later days are refused, two clicks and Apply put the range in the address', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin')
    const root = app.pageRoot
    await root.locator('[data-admin-select="period"]').click()
    await page.getByRole('listbox').getByRole('option', { name: 'Custom range…' }).click()
    const picker = page.locator('[data-admin-range-picker]')
    await expect(picker).toBeVisible()
    const apply = picker.locator('[data-admin-range-apply]')

    const days = picker.locator('[data-day]:not([aria-disabled])')
    const n = await days.count()
    expect(n).toBeGreaterThan(5)
    // a day after today cannot be chosen
    const later = picker.locator('[data-day][aria-disabled]').last()
    if ((await later.count()) > 0) {
      await later.click({ force: true })
    }
    await days.nth(n - 6).click()
    await expect(apply).toHaveAttribute('aria-disabled', 'true')
    await days.nth(n - 2).click()
    await expect(picker).toContainText('5 days')
    await apply.click()
    await expect(picker).toHaveCount(0)
    await expect(page).toHaveURL(/from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}|to=\d{4}-\d{2}-\d{2}.*from=/)

    // a fixed period again drops the range
    await root.locator('[data-admin-select="period"]').click()
    await page.getByRole('listbox').getByRole('option').first().click()
    await expect(page).not.toHaveURL(/from=/)
  })
})

test.describe('Sub-screens', () => {
  test('a log row opens its details under it (click or Enter); Escape closes and gives the row back its focus', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/activity')
    const row = app.pageRoot.locator('[data-admin-log-row="signin"], [data-admin-log-row="system"], [data-admin-log-row="change"]').first()
    await expect(row).toBeVisible()
    await row.locator('td').first().click()
    const details = page.locator('[data-admin-log-details]')
    await expect(details).toBeVisible()
    await expect(details).toContainText('When')
    await page.keyboard.press('Escape')
    await expect(details).toHaveCount(0)
    await expect(row).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(details).toBeVisible()
    await page.keyboard.press('Escape')
  })

  test('the splash screen dialog waits for a picture and refuses a file that is not one (nothing is uploaded)', { tag: [TAG.admin] }, async ({ app, page }) => {
    const sent: string[] = []
    await page.route(/\/Branding\/Splashscreen/, async (route) => {
      if (route.request().method() !== 'GET') sent.push(route.request().method())
      return route.fallback()
    })
    await app.goto('/admin/server')
    await app.pageRoot.locator('[data-admin-row-action="replace-splash"]').click()
    const dialog = page.locator('[data-admin-splash-dialog]')
    await expect(dialog.locator('[data-admin-splash-upload]')).toHaveAttribute('aria-disabled', 'true')
    await dialog.locator('[data-admin-picture-input]').setInputFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') })
    await expect(dialog).toContainText('notes.pdf is not a picture')
    await expect(dialog.locator('[data-admin-splash-upload]')).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    expect(sent).toEqual([])
  })

  test('library pictures list the four kinds with Replace or Add', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    const folders = await adminApi.request<{ ItemId: string }[]>('GET', '/Library/VirtualFolders')
    test.skip(folders.length === 0, 'no library on the test server')
    await app.goto(`/admin/libraries/${folders[0]!.ItemId}`)
    await app.pageRoot.locator('[data-admin-row-action="pictures"]').click()
    const dialog = page.locator('[data-admin-library-pictures]')
    for (const kind of ['Primary', 'Backdrop', 'Thumb', 'Logo']) await expect(dialog.locator(`[data-admin-library-picture="${kind}"]`)).toBeVisible()
    await expect(dialog.locator('[data-admin-library-picture="Logo"] button')).toHaveText(/Replace|Add/)
    await page.keyboard.press('Escape')
  })
})
