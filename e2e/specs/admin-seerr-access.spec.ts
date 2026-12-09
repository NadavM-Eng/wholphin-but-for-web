// The admin side of Request content without a Seerr sign-in, against the stand-in (VITE_SIGNUP_MOCK=1): people asking to request content appear live in "Waiting for approval" with their tag and reason, Approve and Decline (with a note) take them off, and Server › Request service tests and saves a key (Save only after a passing test), shows Connected, and disconnects. Skipped without the stand-in.
import type { Page } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'

type Mock = {
  reset(o?: { empty?: boolean }): void
  addAsk(o?: { name?: string; reason?: 'no_account' | 'no_permission'; note?: string | null }): { id: string }
  setConnection(state: 'ok' | 'bad_key' | 'unreachable' | 'not_configured' | 'csrf_on', source?: 'env' | 'admin'): void
  snapshot(): { rows: { id: string; state: string; declineReason: string | null }[] }
}
const hasMock = (page: Page) => page.evaluate(() => typeof (window as unknown as { __wwSeerrAccessMock?: unknown }).__wwSeerrAccessMock === 'object')
const mock = <T,>(page: Page, fn: (m: Mock) => T) => page.evaluate(`(${fn.toString()})(window.__wwSeerrAccessMock)`) as Promise<T>

/** The stand-in is loaded on first use: open a page that uses it, then wait for its console control. */
async function withMock(page: Page) {
  await expect.poll(() => hasMock(page), { timeout: 10_000 }).toBe(true)
}

test.describe('Seerr access (admin)', () => {
  test('asks appear live in Waiting for approval; Approve and Decline with a note', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/users')
    // settings follow the account (saved on the server): never inherit another run's language
    await app.setPreference('userInterfaceLanguage', null)
    const ready = await expect
      .poll(() => hasMock(page), { timeout: 10_000 })
      .toBe(true)
      .then(() => true)
      .catch(() => false)
    test.skip(!ready, 'needs the stand-in: VITE_SIGNUP_MOCK=1')
    await mock(page, (m) => {
      m.reset({ empty: true })
      m.setConnection('ok', 'admin')
    })
    const root = app.pageRoot
    await mock(page, (m) => {
      m.addAsk({ name: 'Sam Tester', reason: 'no_account', note: 'Mostly kids films' })
      m.addAsk({ name: 'Mika Tester', reason: 'no_permission' })
    })
    const sam = root.locator('[data-admin-access]', { hasText: 'Sam Tester' })
    const mika = root.locator('[data-admin-access]', { hasText: 'Mika Tester' })
    await expect(sam).toBeVisible({ timeout: 10_000 })
    await expect(mika).toBeVisible()
    await expect(sam).toContainText('Request content')
    await expect(sam).toContainText('No request account yet')
    await expect(sam).toContainText('Mostly kids films')
    await expect(mika).toContainText("Has a request account that can't request yet")
    await page.screenshot({ path: test.info().outputPath('access-queue.png') })

    await sam.locator('[data-admin-access-action="approve"]').click()
    await expect(sam).toHaveCount(0, { timeout: 10_000 })

    await mika.locator('[data-admin-access-action="decline"]').click()
    const field = page.locator('input[name="decline-note"]')
    await expect(field).toBeVisible()
    await field.fill('Let us talk on Saturday')
    await page.screenshot({ path: test.info().outputPath('access-decline.png') })
    await page.getByRole('button', { name: /^Decline$/ }).click()
    await expect(mika).toHaveCount(0, { timeout: 10_000 })
    // "Decided (n)", closed at first: who got access or was declined, by whom, and why
    const toggle = root.locator('[data-admin-access-decided-toggle]')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await toggle.click()
    const decided = root.locator('[data-admin-access-decided-row]')
    await expect(decided.filter({ hasText: 'Sam Tester' })).toContainText('Approved')
    await expect(decided.filter({ hasText: 'Mika Tester' })).toContainText('Let us talk on Saturday')
    await expect(decided.filter({ hasText: 'Mika Tester' })).toContainText('by ')
    await decided.filter({ hasText: 'Mika Tester' }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('access-decided.png') })
    const snap = await mock(page, (m) => m.snapshot())
    expect(snap.rows.find((a) => a.state === 'declined')?.declineReason).toBe('Let us talk on Saturday')
    expect(snap.rows.some((a) => a.state === 'approved')).toBe(true)
  })

  test('Server › Request service: disconnect, test, save, connected; a server-set key is read-only', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/server')
    await app.setPreference('userInterfaceLanguage', null)
    const ready = await expect
      .poll(() => hasMock(page), { timeout: 10_000 })
      .toBe(true)
      .then(() => true)
      .catch(() => false)
    test.skip(!ready, 'needs the stand-in: VITE_SIGNUP_MOCK=1')
    const root = app.pageRoot
    const summary = root.locator('[data-admin-panel="request-service-summary"]')
    await expect(summary).toBeVisible({ timeout: 10_000 })
    await summary.getByRole('link').click()
    await expect(page).toHaveURL(/\/admin\/server\/requests$/)

    // the stand-in starts connected: Disconnect (with its confirmation), then connect again
    await expect(root.locator('[data-admin-seerr-connected]')).toBeVisible()
    await root.locator('[data-admin-seerr-action="disconnect"]').click()
    await page.getByRole('dialog').getByRole('button', { name: /^Disconnect$/ }).click()
    const key = root.locator('input[name="seerr-api-key"]')
    const save = root.locator('[data-admin-seerr-action="save"]')
    const testBtn = root.locator('[data-admin-seerr-action="test"]')
    await expect(key).toBeVisible({ timeout: 10_000 })
    await expect(key).toHaveAttribute('type', 'password')

    // a refused key: Save stays off, the reason shows
    await key.fill('a-bad-key-000')
    await testBtn.click()
    await expect(root.locator('[data-admin-seerr-result="failed"]')).toContainText('Seerr refused this key')
    await expect(save).toHaveAttribute('aria-disabled', 'true')

    // a good key: Save after the test passes
    await key.fill('good-key-12345678')
    await expect(save).toHaveAttribute('aria-disabled', 'true')
    await testBtn.click()
    await expect(root.locator('[data-admin-seerr-result="ok"]')).toBeVisible()
    await root.locator('[data-admin-reveal-password]').click()
    await expect(key).toHaveAttribute('type', 'text')
    await save.click()
    await expect(root.locator('[data-admin-seerr-connected]')).toBeVisible()
    await expect(key).toHaveCount(0)
    // the key is never shown back
    expect(await page.content()).not.toContain('good-key-12345678')
    await page.screenshot({ path: test.info().outputPath('request-service-connected.png') })

    // a key set in the server's configuration: no field, no Disconnect
    await mock(page, (m) => m.setConnection('ok', 'env'))
    await page.goto('/admin/server')
    await withMock(page)
    await mock(page, (m) => m.setConnection('ok', 'env'))
    await root.locator('[data-admin-panel="request-service-summary"]').getByRole('link').click()
    await expect(root.locator('[data-admin-seerr-env]')).toBeVisible({ timeout: 10_000 })
    await expect(root.locator('input[name="seerr-api-key"]')).toHaveCount(0)
    await expect(root.locator('[data-admin-seerr-action="disconnect"]')).toHaveCount(0)
  })

  test('pictures: phone width and Hebrew, nothing runs off the side', { tag: [TAG.admin] }, async ({ app, page }) => {
    // the language is saved on the account: always put it back, also when a check fails
    test.info().attach('note', { body: 'language reset to the default afterwards' })
    const resetLanguage = () => app.setPreference('userInterfaceLanguage', null).catch(() => undefined)
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    const shot = (name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) })
    try {
      for (const [label, lang, size] of [
        ['phone', 'en', { width: 390, height: 844 }],
        ['hebrew', 'he', { width: 1440, height: 900 }],
        ['hebrew-phone', 'he', { width: 390, height: 844 }],
      ] as const) {
        await page.setViewportSize(size)
        await app.goto('/admin/users')
        const ready = await expect
          .poll(() => hasMock(page), { timeout: 10_000 })
          .toBe(true)
          .then(() => true)
          .catch(() => false)
        test.skip(!ready, 'needs the stand-in: VITE_SIGNUP_MOCK=1')
        if (lang === 'he') {
          await app.setPreference('userInterfaceLanguage', 'he')
          // the choice is saved on the account first; a fresh load shows the page in it
          await page.waitForTimeout(500)
          await page.reload()
          await expect(page.locator('html')).toHaveAttribute('lang', 'he', { timeout: 15_000 })
          await expect(page.getByText('ממתינים לאישור').first()).toBeVisible({ timeout: 15_000 })
        }
        await withMock(page)
        await mock(page, (m) => {
          m.reset({ empty: true })
          m.setConnection('ok', 'admin')
          m.addAsk({ name: 'Sam Tester', reason: 'no_account', note: 'Mostly kids films, and a long note that has to wrap on a phone' })
          m.addAsk({ name: 'מיכל בודקת', reason: 'no_permission' })
        })
        const root = app.pageRoot
        await expect(root.locator('[data-admin-access]').first()).toBeVisible({ timeout: 10_000 })
        await root.locator('[data-admin-access]').first().scrollIntoViewIfNeeded()
        expect(await overflow(), `${label}: queue fits`).toBeLessThanOrEqual(0)
        await shot(`${label}-queue`)
        await root.locator('[data-admin-access-action="decline"]').first().click()
        await expect(page.locator('input[name="decline-note"]')).toBeVisible()
        await shot(`${label}-decline`)
        await page.keyboard.press('Escape')
        await page.getByRole('button', { name: /^(Cancel|ביטול)$/ }).click().catch(() => undefined)

        await page.goto('/admin/server/requests')
        await withMock(page)
        await expect(root.locator('[data-admin-seerr-connected]')).toBeVisible({ timeout: 10_000 })
        expect(await overflow(), `${label}: page fits`).toBeLessThanOrEqual(0)
        await shot(`${label}-service-connected`)
        await root.locator('[data-admin-seerr-action="replace"]').click()
        await root.locator('input[name="seerr-api-key"]').fill('a-bad-key-000')
        await root.locator('[data-admin-seerr-action="test"]').click()
        await expect(root.locator('[data-admin-seerr-result="failed"]')).toBeVisible()
        expect(await overflow(), `${label}: failed state fits`).toBeLessThanOrEqual(0)
        await shot(`${label}-service-failed`)
      }
    } finally {
      await resetLanguage()
    }
  })
})
