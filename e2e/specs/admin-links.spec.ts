// Links from admin pages into other areas: a library's "Edit" opens the item editor, the Users page links to the default settings, and a user's page has their app settings panel. Looks only, changes nothing.
import { TAG, expect, test } from '../fixtures'

test('admin pages link to the item editor and to the settings pages', { tag: [TAG.admin] }, async ({ app, page }) => {
  await app.goto('/admin/libraries')
  // settings follow the account (saved on the server): never inherit another run's language
  await app.setPreference('userInterfaceLanguage', null)
  await page.reload()
  await expect(page.locator('html')).not.toHaveAttribute('lang', 'he')
  const root = app.pageRoot
  const library = root.locator('[data-admin-library]').first()
  await expect(library).toBeVisible({ timeout: 15_000 })
  const id = await library.getAttribute('data-admin-library')
  await library.click()
  const edit = root.locator('[data-admin-action="edit-library"]')
  await expect(edit).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('library-edit-link.png') })
  await edit.click()
  await expect(page).toHaveURL(new RegExp(`/item/${id}/edit$`, 'i'))

  await app.goto('/admin/users')
  const defaults = root.locator('[data-admin-panel="users"]').getByRole('link', { name: 'Default settings' })
  await expect(defaults).toBeVisible({ timeout: 15_000 })
  await page.screenshot({ path: test.info().outputPath('users-default-settings-link.png') })

  await root.locator('[data-admin-user]').first().getByRole('link').first().click()
  const person = root.locator('[data-admin-panel="person-settings-link"]')
  await expect(person).toBeVisible({ timeout: 15_000 })
  await person.scrollIntoViewIfNeeded()
  await page.screenshot({ path: test.info().outputPath('user-person-settings.png') })
})
