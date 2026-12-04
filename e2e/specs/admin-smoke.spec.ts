// Admin smoke: /admin renders its Overview page (a level-1 heading, no error message) for the administrator.
import { TAG, expect, test } from '../fixtures'

test('/admin renders a heading', { tag: [TAG.admin] }, async ({ page, app }) => {
  await app.goto('/admin')
  await expect(page).toHaveURL((u) => u.pathname === '/admin')
  await expect(app.pageRoot.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(app.pageRoot.getByRole('alert')).toHaveCount(0)
})
