// Admin pages update without a reload: a new and a deleted account appear and go on the Users page, a new device on the Devices page (socket messages), a policy changed elsewhere reaches the open user page when the admin comes back to the tab, and a new sign-up request reaches the waiting list and its badge at once (our server's live channel) while an open Approve dialog keeps what the admin typed.
import type { Page } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'
import { assertThrowaway, e2eDeviceId, testServerEnv } from '../fixtures/env'

/** Marks the page so a reload would show (the marker would be gone). */
const markPage = (page: Page) => page.evaluate(() => Object.assign(window, { __wwNoReload: true }))
const stillSamePage = (page: Page) => page.evaluate(() => (window as unknown as { __wwNoReload?: boolean }).__wwNoReload === true)

/** Pretends the tab was hidden for a while and shown again (headless pages are always visible). */
async function leaveAndComeBack(page: Page, awayMs: number) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForTimeout(awayMs)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

test.describe('Live admin pages', () => {
  test('the Users page shows an account made and deleted elsewhere, keeping the focus', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    await app.goto('/admin/users')
    const root = app.pageRoot
    await expect(root.locator('[data-admin-user]').first()).toBeVisible()
    await markPage(page)
    const search = root.locator('input[name="search"]')
    await search.focus()

    // made and deleted here (deleting is part of the test), so not through createUser's own clean-up
    const name = `wholphin-e2e-live-${Math.random().toString(36).slice(2, 8)}`
    const user = { id: (await adminApi.request<{ Id: string }>('POST', '/Users/New', { body: { Name: name } })).Id }
    adminApi.track(`user ${name}`, async () => void (await adminApi.request('DELETE', `/Users/${user.id}`).catch(() => undefined)))
    const row = root.locator(`[data-admin-user="${user.id}"]`)
    await expect(row).toBeVisible({ timeout: 10_000 })
    await expect(search).toBeFocused()

    await adminApi.request('DELETE', `/Users/${user.id}`)
    await expect(row).toHaveCount(0, { timeout: 10_000 })
    expect(await stillSamePage(page)).toBe(true)
  })

  test('the Devices page shows a device that just signed in', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    const base = assertThrowaway(testServerEnv().url)
    const user = await adminApi.createUser('live-device')
    const password = `Pw-${Math.random().toString(36).slice(2)}-Aa1`
    await adminApi.request('POST', '/Users/Password', { query: { userId: user.id }, body: { NewPw: password } })
    const deviceId = e2eDeviceId('live-check')
    const auth = (token?: string) => `MediaBrowser Client="wholphin-e2e", Device="e2e live", DeviceId="${deviceId}", Version="1"${token ? `, Token="${token}"` : ''}`
    // signing out or deleting the account usually removes the device already
    adminApi.track(`device ${deviceId}`, async () => void (await adminApi.request('DELETE', '/Devices', { query: { id: deviceId } }).catch(() => undefined)))

    await app.goto('/admin/devices')
    const root = app.pageRoot
    await expect(root.locator('[data-admin-device]').first()).toBeVisible()
    await markPage(page)

    const r = await fetch(`${base}/Users/AuthenticateByName`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: auth() }, body: JSON.stringify({ Username: user.name, Pw: password }) })
    expect(r.status).toBe(200)
    const token = ((await r.json()) as { AccessToken: string }).AccessToken
    try {
      await expect(root.locator(`[data-admin-device="${deviceId}"]`).first()).toBeVisible({ timeout: 10_000 })
      expect(await stillSamePage(page)).toBe(true)
    } finally {
      await fetch(`${base}/Sessions/Logout`, { method: 'POST', headers: { Authorization: auth(token) } })
    }
  })

  test('a policy changed elsewhere reaches the open user page on return, and what the admin typed stays', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    const user = await adminApi.createUser('live-policy')
    await app.goto(`/admin/users/${user.id}`)
    const root = app.pageRoot
    const lockout = root.locator('[data-admin-field="LoginAttemptsBeforeLockout"] input')
    const sessions = root.locator('[data-admin-field="MaxActiveSessions"] input')
    await expect(lockout).toHaveAttribute('placeholder', 'Never')
    await markPage(page)

    // the admin starts an edit here...
    await sessions.fill('4')
    await sessions.focus()
    await expect(root.locator('[data-admin-save-bar]')).toBeVisible()
    const scrollBefore = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0)
    // ...while the same account's lock-out is changed elsewhere (Jellyfin sends no message for a policy)
    const current = await adminApi.request<{ Policy: Record<string, unknown> }>('GET', `/Users/${user.id}`)
    await adminApi.request('POST', `/Users/${user.id}/Policy`, { body: { ...current.Policy, LoginAttemptsBeforeLockout: 7 } })

    await leaveAndComeBack(page, 3_200)
    await expect(lockout).toHaveValue('7', { timeout: 10_000 })
    await expect(root.locator('[data-admin-save-bar]')).toBeVisible()
    await expect(sessions).toHaveValue('4')
    await expect(sessions).toBeFocused()
    expect(await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0)).toBe(scrollBefore)
    expect(await stillSamePage(page)).toBe(true)
  })

  test('a new sign-up request reaches the waiting list and its badge at once; the open Approve dialog keeps its ticks and typing', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/users')
    const panel = page.locator('[data-admin-panel="signups"]')
    const seen = await panel.waitFor({ timeout: 15_000 }).then(
      () => true,
      () => false,
    )
    test.skip(!seen, 'the dev server runs without VITE_SIGNUP_MOCK=1')
    const badge = panel.locator('[data-admin-signup-badge]')
    await expect(badge).toHaveText(/^\d+$/)
    const before = Number(await badge.textContent())
    await markPage(page)

    // the admin is in the middle of an approval
    await panel.locator('[data-admin-signup="fx-pending-en"] [data-admin-signup-action="approve"]').click()
    const dialog = page.locator('[data-admin-signup-approve]')
    await expect(dialog).toBeVisible()
    const nameField = dialog.getByRole('textbox', { name: 'Name to sign in with' })
    await nameField.fill('wholphin-e2e-typed')
    const box = dialog.getByRole('group', { name: 'Libraries', exact: true }).locator('input[type="checkbox"]').first()
    await box.check({ force: true })

    // meanwhile someone asks for an account (the mock's console control, as a visitor's request would)
    await page.evaluate(() => {
      const control = (globalThis as unknown as { __wwSignupMock: { add: (r: object) => unknown } }).__wwSignupMock
      control.add({ kind: 'signup', username: 'Invented Newcomer', note: 'Invented: a new request', deviceId: 'wholphin-e2e-live-dev', deviceName: 'Edge' })
    })
    // well inside the minute poll: only the live channel can bring it this fast
    await expect(badge).toHaveText(String(before + 1), { timeout: 5_000 })
    await expect(panel).toContainText('Invented Newcomer')
    await expect(dialog).toBeVisible()
    await expect(nameField).toHaveValue('wholphin-e2e-typed')
    await expect(box).toBeChecked()
    expect(await stillSamePage(page)).toBe(true)
    await page.keyboard.press('Escape')
  })
})
