// Admin drawer: inside /admin the side drawer shows the admin navigation (Back to media, the subjects); outside it shows the media items again; Back to media lands on Home.
import { TAG, expect, test } from '../fixtures'

const SUBJECT_IDS = ['overview', 'server', 'users', 'libraries', 'playback', 'devices', 'plugins', 'maintenance', 'livetv', 'network']

test('inside /admin the drawer lists Back to media and every subject', { tag: [TAG.admin] }, async ({ page, app }) => {
  await app.goto('/admin')
  const drawer = app.drawer
  await expect(drawer.locator('[data-drawer-id="admin-back"]')).toHaveCount(1)
  for (const id of SUBJECT_IDS) await expect(drawer.locator(`[data-drawer-id="admin-${id}"]`)).toHaveCount(1)

  // Overview is selected; every subject is built now: none is greyed out, each opens its page
  const overview = drawer.locator('[data-drawer-id="admin-overview"]')
  await expect(overview).toHaveAttribute('aria-current', 'page')
  for (const id of SUBJECT_IDS) await expect(drawer.locator(`[data-drawer-id="admin-${id}"]`)).not.toHaveAttribute('aria-disabled', 'true')
  // the media items and the Admin entry are not shown in here; Settings stays
  await expect(drawer.locator('[data-drawer-id="a_favorites"]')).toHaveCount(0)
  await expect(drawer.locator('[data-drawer-id="admin"]')).toHaveCount(0)
  await expect(drawer.getByRole('link', { name: 'Settings' })).toHaveCount(1)

  // a subject that was the last one built opens its page
  await drawer.hover()
  await drawer.locator('[data-drawer-id="admin-plugins"]').click()
  await expect(page).toHaveURL((u) => u.pathname === '/admin/plugins')
})

test('Back to media lands on Home, where the media items and the Admin entry are back', { tag: [TAG.admin] }, async ({ page, app }) => {
  await app.goto('/admin')
  await app.drawer.hover()
  await app.drawer.locator('[data-drawer-id="admin-back"]').click()
  await expect(page).toHaveURL((u) => u.pathname === '/')
  await app.expectHome()
  await expect(app.drawer.locator('[data-drawer-id="a_favorites"]')).toHaveCount(1)
  await expect(app.drawer.locator('[data-drawer-id="admin"]')).toHaveCount(1)
  await expect(app.drawer.locator('[data-drawer-id="admin-back"]')).toHaveCount(0)
})
