// Admin gate: a non-administrator who opens /admin lands on Home and has no Admin entry; an administrator sees the entry and reaches /admin.
import { TAG, expect, test } from '../fixtures'
import { storageStatePath } from '../projects'

// Assumed marker (docs/spec/admin/build-plan.md 3.3 gives no id): the drawer's pinned Admin entry carries data-drawer-id="admin".
const ADMIN_ENTRY = '[data-drawer-id="admin"]'

test.describe('as a non-administrator', () => {
  // the seeded test user's signed-in profile (the desktop project's), not the admin project's
  test.use({ storageState: storageStatePath('desktop') })

  test('/admin redirects to Home and the drawer has no Admin entry', { tag: [TAG.admin] }, async ({ page, app }) => {
    await page.goto('/admin')
    await app.expectHome()
    await expect(app.drawer).toBeVisible()
    await expect(app.drawer.locator(ADMIN_ENTRY)).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1, name: /admin/i })).toHaveCount(0)
  })
})

test.describe('as the administrator', () => {
  test('the drawer shows the Admin entry and it opens /admin', { tag: [TAG.admin] }, async ({ page, app }) => {
    await app.goto('/')
    await app.expectHome()
    const entry = app.drawer.locator(ADMIN_ENTRY)
    await expect(entry).toHaveCount(1)
    await app.drawer.hover()
    await entry.click()
    await expect(page).toHaveURL((u) => u.pathname === '/admin')
    await expect(app.pageRoot.getByRole('heading', { level: 1 })).toBeVisible()
  })
})
