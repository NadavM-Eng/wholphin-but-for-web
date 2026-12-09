// Admin Server (design D): the panels against the test server; a real save of the server name and login disclaimer (restored afterwards), a throwaway API key created and revoked through the page, the leave-with-changes question, and Restart / Shut down with MOCKED answers (nothing reaches the server).
import { TAG, expect, test } from '../fixtures'

interface Config {
  ServerName?: string
}
interface Branding {
  LoginDisclaimer?: string | null
}
interface Keys {
  Items?: { AppName: string; AccessToken: string }[]
}

test.describe('Server page', () => {
  test('shows its panels, the versions and the disks', { tag: [TAG.admin] }, async ({ app }) => {
    await app.goto('/admin/server')
    const root = app.pageRoot
    await expect(root.getByRole('heading', { level: 1, name: 'Server' })).toBeVisible()
    for (const name of ['General', 'Branding', 'About', 'Paths and storage', 'API keys']) {
      await expect(root.getByRole('heading', { level: 2, name })).toBeVisible()
    }
    await expect(root.locator('[data-admin-panel="about"]')).toContainText(/10\.\d+\.\d+/)
    await expect(root.locator('[data-admin-disk]').first()).toBeVisible()
    // no Save bar until something changes
    await expect(root.locator('[data-admin-save-bar]')).toHaveCount(0)
  })

  test('the Quick Connect switch really turns Quick Connect on and off (/QuickConnect/Enabled)', { tag: [TAG.admin] }, async ({ app, adminApi }) => {
    await adminApi.snapshotConfig('system')
    const enabled = () => adminApi.request<boolean>('GET', '/QuickConnect/Enabled')
    const before = await enabled()
    await app.goto('/admin/server')
    const root = app.pageRoot
    const toggle = root.locator('[data-admin-field="QuickConnectAvailable"] [role="switch"]')
    const bar = root.locator('[data-admin-save-bar]')
    for (const want of [!before, before]) {
      await expect(toggle).toHaveAttribute('aria-checked', String(!want))
      await toggle.click()
      await bar.locator('[data-admin-save]').click()
      await expect(bar).toHaveCount(0)
      await expect.poll(enabled).toBe(want)
    }
  })

  test('server name and login disclaimer: saved together through the bar, then restored', { tag: [TAG.admin] }, async ({ app, adminApi }) => {
    await adminApi.snapshotConfig('system')
    await adminApi.snapshotConfig('branding')
    const name = adminApi.name('server')
    await app.goto('/admin/server')
    const root = app.pageRoot
    await root.locator('[data-admin-field="ServerName"] input').fill(name)
    await root.locator('[data-admin-field="LoginDisclaimer"] input').fill('wholphin-e2e disclaimer')
    const bar = root.locator('[data-admin-save-bar]')
    await expect(bar).toContainText('2 changes are not saved yet')
    await expect(bar).toContainText('server name, login disclaimer')
    await bar.locator('[data-admin-save]').click()
    await expect(bar).toHaveCount(0)
    expect((await adminApi.request<Config>('GET', '/System/Configuration')).ServerName).toBe(name)
    expect((await adminApi.request<Branding>('GET', '/System/Configuration/branding')).LoginDisclaimer).toBe('wholphin-e2e disclaimer')
  })

  test('leaving with unsaved changes asks first; Stay keeps them, Leave goes (the Save bar of every draft page)', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    const me = await adminApi.request<{ Id: string }>('GET', '/Users/Me')
    await app.goto(`/admin/users/${me.Id}`)
    const root = app.pageRoot
    await root.locator('[data-admin-field="EnableLyricManagement"] [role="switch"]').click()
    await root.getByRole('link', { name: 'Users' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Leave without saving?')
    await dialog.getByRole('button', { name: 'Stay' }).click()
    await expect(root.locator('[data-admin-save-bar]')).toBeVisible()
    await root.getByRole('link', { name: 'Users' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Leave' }).click()
    await expect(page).toHaveURL(/\/admin\/users$/)
  })

  test('API key: created through the page, revealed only on a click, revoked after a confirmation', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    const appName = adminApi.name('key')
    adminApi.track(`api key ${appName}`, async () => {
      const left = ((await adminApi.request<Keys>('GET', '/Auth/Keys')).Items ?? []).find((k) => k.AppName === appName)
      if (left) await adminApi.request('DELETE', `/Auth/Keys/${left.AccessToken}`)
    })
    await app.goto('/admin/server')
    const root = app.pageRoot
    await root.locator('[data-admin-action="new-key"]').click()
    const form = page.locator('[data-admin-new-key]')
    await form.getByRole('textbox').fill(appName)
    await form.getByRole('button', { name: 'Create key' }).click()
    // shown once in full (K-Dialogs), then Done
    const shown = page.locator('[data-admin-new-key-shown]')
    await expect(shown).toBeVisible()
    const token = ((await adminApi.request<Keys>('GET', '/Auth/Keys')).Items ?? []).find((k) => k.AppName === appName)!.AccessToken
    await expect(shown.locator('[data-admin-new-key-text]')).toHaveText(token)
    await shown.getByRole('button', { name: 'Done' }).click()
    await expect(shown).toHaveCount(0)
    const row = root.locator('[data-admin-field="api-key"]').filter({ hasText: appName })
    await expect(row).toBeVisible()
    // masked until Reveal
    await expect(row.locator('[data-admin-key-text]')).not.toContainText(token)
    await row.locator('[data-admin-row-action="reveal"]').click()
    await expect(row.locator('[data-admin-key-text]')).toHaveText(token)
    await row.locator('[data-admin-row-action="reveal"]').click()
    await expect(row.locator('[data-admin-key-text]')).not.toContainText(token)

    await row.locator('[data-admin-row-action="revoke"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    await expect(row).toBeVisible()
    await row.locator('[data-admin-row-action="revoke"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Revoke key' }).click()
    await expect(row).toHaveCount(0)
    await expect.poll(async () => ((await adminApi.request<Keys>('GET', '/Auth/Keys')).Items ?? []).some((k) => k.AppName === appName)).toBe(false)
  })

  test('Restart and Shut down: Cancel sends nothing; confirming sends one request (mocked)', { tag: [TAG.admin] }, async ({ app, page }) => {
    const sent: string[] = []
    await page.route(/\/System\/(Restart|Shutdown)$/, async (route) => {
      sent.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`)
      await route.fulfill({ status: 204, body: '' })
    })
    await app.goto('/admin/server')
    const root = app.pageRoot
    await root.locator('[data-admin-danger="restart"] button').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    expect(sent).toEqual([])
    await root.locator('[data-admin-danger="restart"] button').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Restart' }).click()
    await expect.poll(() => sent).toEqual(['POST /System/Restart'])

    // the page answers "restarting" now; reload to start clean for the second check
    await app.goto('/admin/server')
    sent.length = 0
    await root.locator('[data-admin-danger="shutdown"] button').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await dialog.getByRole('button', { name: 'Shut down', exact: true }).click()
    await expect.poll(() => sent).toEqual(['POST /System/Shutdown'])
  })
})
