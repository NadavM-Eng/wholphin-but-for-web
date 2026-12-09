// Admin › Users › "Waiting for approval" against the sign-up mock (dev server started with VITE_SIGNUP_MOCK=1; skipped otherwise) and the throwaway Jellyfin: the badge, nothing ticked, the name clash, a real account with exactly the ticked library, Reject, the set-up link, Remove of a half-made approval.
import type { Page } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'
import { assertThrowaway, e2eDeviceId, testServerEnv } from '../fixtures/env'

/** The sign-up mock as the dev server serves it to the page (imported there, in the page's own module graph). */
const MOCK_MODULE = '/src/api/signup/mock.ts'

interface JfUser {
  Id: string
  Name: string
  Policy: { EnableAllFolders: boolean; EnabledFolders: string[]; IsHidden: boolean; IsAdministrator: boolean; EnableContentDownloading: boolean; EnableLiveTvAccess: boolean }
}

/** The panel, or a skip when this dev server runs without the mock (there is no sign-up server on the test machines). */
async function openPanel(page: Page) {
  const panel = page.locator('[data-admin-panel="signups"]')
  const seen = await panel.waitFor({ timeout: 15_000 }).then(
    () => true,
    () => false,
  )
  test.skip(!seen, 'the dev server runs without VITE_SIGNUP_MOCK=1')
  return panel
}

test.describe('Sign-up approval', () => {
  test('approve with exactly the ticked library, reject, set-up link, remove a half-made approval', { tag: [TAG.admin] }, async ({ app, page, adminApi, guard }) => {
    // the mock's half-made account has a made-up id, which Jellyfin refuses as malformed: that counts as already gone
    guard.allow(/http 400 DELETE .*\/Users\/fx-jf-unfinished/, "the mock's made-up account id")
    await app.goto('/admin/users')
    const panel = await openPanel(page)
    // the fixtures: requests to decide, one held by another administrator, half-made ones
    await expect(panel.locator('[data-admin-signup-badge]')).toHaveText(/^\d+$/)
    await expect(panel.locator('[data-admin-signup="fx-approving-other"]')).toContainText('Another administrator is approving this')

    // Approve: nothing is ticked, so the main button waits
    await panel.locator('[data-admin-signup="fx-pending-en"] [data-admin-signup-action="approve"]').click()
    const dialog = page.locator('[data-admin-signup-approve]')
    await expect(dialog).toBeVisible()
    const boxes = dialog.locator('input[type="checkbox"]')
    expect(await boxes.count()).toBeGreaterThan(2)
    for (const box of await boxes.all()) await expect(box).not.toBeChecked()
    const submit = dialog.locator('[data-admin-signup-approve-submit]')
    await expect(submit).toHaveAttribute('aria-disabled', 'true')
    // nothing ticked: Approve is simply off (no hint since the copy review); no summary yet
    await expect(dialog.locator('[data-admin-signup-summary]')).toHaveCount(0)
    // "Requests" is offered next to Downloads and Live TV where the server has Seerr access (the stand-in does)
    await expect(dialog.getByRole('checkbox', { name: 'Requests', exact: true })).not.toBeChecked()

    // a name Jellyfin already has is refused
    const users = await adminApi.request<JfUser[]>('GET', '/Users')
    const nameField = dialog.getByRole('textbox', { name: 'Name to sign in with' })
    await nameField.fill(users[0]!.Name.toUpperCase())
    await expect(dialog.locator('[data-admin-signup-name-taken]')).toBeVisible()

    // a fresh name and one library: the account gets exactly that library, hidden, no downloads, no Live TV
    const name = adminApi.name('signup')
    adminApi.track(`user ${name}`, async () => {
      const made = (await adminApi.request<JfUser[]>('GET', '/Users')).find((u) => u.Name === name)
      if (made) await adminApi.request('DELETE', `/Users/${made.Id}`)
    })
    await nameField.fill(name)
    const libraries = dialog.getByRole('group', { name: 'Libraries', exact: true }).locator('label')
    const firstLibrary = libraries.first()
    const libraryName = (await firstLibrary.innerText()).trim()
    await firstLibrary.click()
    await expect(submit).not.toHaveAttribute('aria-disabled', 'true')
    // names sit in direction isolates (U+2066-2069) inside the sentence
    const summary = dialog.locator('[data-admin-signup-summary]')
    await expect.poll(async () => (await summary.innerText()).replace(/[⁦-⁩]/g, '')).toContain(`will open ${libraryName} only.`)
    await submit.click()
    await expect(dialog).toBeHidden({ timeout: 20_000 })
    await expect(page.locator('[data-admin-notice="ok"]').filter({ hasText: 'is approved' })).toBeVisible()
    await expect(panel.locator('[data-admin-signup="fx-pending-en"]')).toHaveAttribute('data-state', 'approved')

    const made = (await adminApi.request<JfUser[]>('GET', '/Users')).find((u) => u.Name === name)
    expect(made, 'the account exists').toBeTruthy()
    const folders = await adminApi.request<{ Name: string; ItemId: string }[]>('GET', '/Library/VirtualFolders')
    const wanted = folders.find((f) => f.Name === libraryName)!.ItemId.replace(/-/g, '')
    expect(made!.Policy).toMatchObject({ EnableAllFolders: false, IsHidden: true, IsAdministrator: false, EnableContentDownloading: false, EnableLiveTvAccess: false })
    expect(made!.Policy.EnabledFolders.map((id) => id.replace(/-/g, ''))).toEqual([wanted])

    // Reject: a confirmation, then the request leaves the list
    await panel.locator('[data-admin-signup="fx-pending-he"] [data-admin-signup-action="reject"]').click()
    await page.locator('[data-admin-signup-reject] [data-admin-confirm-ok]').click()
    await expect(panel.locator('[data-admin-signup="fx-pending-he"]')).toHaveCount(0)

    // Copy set-up link: shown once, with the ticket in the fragment
    await panel.locator('[data-admin-signup="fx-approved"] [data-admin-signup-action="link"]').click()
    const link = page.locator('[data-admin-signup-link]')
    await expect(link.getByRole('textbox', { name: 'Set-up link' })).toHaveValue(/\/signup\/finish#t=/)
    await link.locator('[data-admin-signup-link-done]').click()

    // Remove on a half-made approval (its account is not on this server: already gone counts as removed)
    await panel.locator('[data-admin-signup="fx-unfinished"] [data-admin-signup-action="remove"]').click()
    await page.locator('[data-admin-signup-remove] [data-admin-confirm-ok]').click()
    await expect(panel.locator('[data-admin-signup="fx-unfinished"]')).toHaveAttribute('data-state', 'pending')
  })

  test('the sign-ups switch, and the settings page with the waiting list limit and the fixed choices', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/users')
    const panel = await openPanel(page)
    const toggle = panel.getByRole('switch', { name: 'Sign-ups open' })
    const before = await toggle.isChecked()
    await toggle.click()
    await expect(page.locator('[data-admin-notice="ok"]').filter({ hasText: before ? 'Sign-ups are closed' : 'Sign-ups are open' })).toBeVisible()
    await expect(toggle).toBeChecked({ checked: !before })

    await panel.getByRole('link', { name: 'Sign-up settings' }).click()
    await expect(page).toHaveURL(/\/admin\/users\/signups$/)
    const settings = page.locator('[data-admin-panel="signup-settings"]')
    await expect(settings.getByRole('switch', { name: 'Email on the form' })).toBeDisabled()
    await expect(settings).toContainText('Hidden')
    const limit = settings.getByRole('textbox', { name: 'Waiting list limit' })
    await limit.fill('12')
    await expect(settings.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
    // wrong passwords never lock new accounts by default (owner, O-95): empty reads "Never"
    const lockout = settings.getByRole('textbox', { name: 'Lock new accounts after wrong passwords' })
    await expect(lockout).toHaveValue('')
    await expect(lockout).toHaveAttribute('placeholder', 'Never')
    await lockout.fill('5')
    // both rows now say Saved (the limit's note stays until that row changes again)
    await expect(settings.getByRole('status').filter({ hasText: 'Saved' })).toHaveCount(2)
  })
})

test.describe('Password reset approval', () => {
  test('a locked-out account: approving sets a one-time password that signs in, and unlocks it; one disabled on purpose needs a tick', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    // locked out the way Jellyfin does it: disabled, with the wrong-password count at the limit
    const victim = await adminApi.createUser('reset')
    const before = await adminApi.request<{ Policy: Record<string, unknown> }>('GET', `/Users/${victim.id}`)
    await adminApi.request('POST', `/Users/${victim.id}/Policy`, { body: { ...before.Policy, IsDisabled: true, LoginAttemptsBeforeLockout: 3, InvalidLoginAttemptCount: 3 } })
    const blocked = await adminApi.createUser('blocked')
    const b0 = await adminApi.request<{ Policy: Record<string, unknown> }>('GET', `/Users/${blocked.id}`)
    await adminApi.request('POST', `/Users/${blocked.id}/Policy`, { body: { ...b0.Policy, IsDisabled: true } })
    // a device signed in to someone else that this account may see (a new account sees every device): asking from it
    // must not count as "signed in on this device" (security fix 2026-12-08)
    const visible = await adminApi.request<{ Items: { Id: string; LastUserId?: string | null }[] }>('GET', '/Devices', { query: { userId: blocked.id } })
    const strangerDevice = visible.Items.find((d) => d.LastUserId && d.LastUserId.replace(/-/g, '') !== blocked.id.replace(/-/g, ''))?.Id
    expect(strangerDevice).toBeTruthy()

    // the requests go into the mock before the Users page first reads it (the mock lives in the page; a reload starts it again)
    await app.goto('/admin')
    await page.locator('a[href="/admin/users"]').first().waitFor()
    const added = await page.evaluate(async ([asks, path]) => {
      const m = (await import(/* @vite-ignore */ path).catch(() => null)) as { sharedMockSignupApi: () => { control: { add: (r: object) => { id: string } } } } | null
      if (!m) return null
      const control = m.sharedMockSignupApi().control
      return asks.map(([name, deviceId]) => control.add({ kind: 'reset', username: name, note: 'Invented: call me', deviceId, deviceName: 'Chrome on Android' }).id)
    }, [[[victim.name, 'wholphin-e2e-never-seen'], [blocked.name, strangerDevice!]], MOCK_MODULE] as const)
    test.skip(!added, 'the dev server runs without VITE_SIGNUP_MOCK=1')
    const [id, blockedId] = added!
    await page.locator('a[href="/admin/users"]').first().click()
    const panel = await openPanel(page)
    const row = panel.locator(`[data-admin-signup="${id}"]`)
    await expect(row).toHaveAttribute('data-request', 'reset')
    await expect(row).toContainText('Password reset')

    // disabled on purpose: Approve waits for the explicit tick
    await panel.locator(`[data-admin-signup="${blockedId}"] [data-admin-signup-action="approve"]`).click()
    const dialog = page.locator('[data-admin-signup-reset]')
    await expect(dialog.locator('[data-admin-signup-reset-account="disabled"]')).toBeVisible()
    await expect(dialog.locator('[data-admin-signup-reset-submit]')).toHaveAttribute('aria-disabled', 'true')
    await expect(dialog.locator('[data-admin-signup-reset-device="new"]')).toContainText('Not signed in on this device right now')
    await expect(dialog.locator('[data-admin-signup-reset-via-link]')).toBeVisible()
    await dialog.getByRole('checkbox', { name: /Also enable the account/ }).check({ force: true })
    await expect(dialog.locator('[data-admin-signup-reset-submit]')).not.toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')

    await row.locator('[data-admin-signup-action="approve"]').click()
    // from Jellyfin 12 a lockout is recognised and undone with the reset; before 12 Jellyfin never saves a lockout, so
    // every disabled account counts as disabled on purpose and needs the owner's tick (security review, F03 follow-up)
    const info = (await (await fetch(`${assertThrowaway(testServerEnv().url)}/System/Info/Public`)).json()) as { Version: string }
    if (Number(info.Version.split('.')[0]) >= 12) {
      await expect(dialog.locator('[data-admin-signup-reset-account="locked"]')).toContainText('Locked by wrong passwords')
    } else {
      await expect(dialog.locator('[data-admin-signup-reset-account="disabled"]')).toBeVisible()
      await dialog.getByRole('checkbox', { name: /Also enable the account/ }).check({ force: true })
    }
    await expect(dialog.locator('[data-admin-signup-reset-device="new"]')).toBeVisible()
    // F3: the asking device was never used with this account, so the main action is a link for the owner to send
    await expect(dialog.locator('[data-admin-signup-reset-via-link]')).toBeVisible()
    await expect(dialog.locator('[data-admin-signup-reset-submit]')).toHaveText('Approve and copy link')
    type MockModule = { sharedMockSignupApi: () => { claim: (t: string) => Promise<{ oneTimePassword: string }>; control: { ticketOf: (id: string) => string | null } } }
    const askingTicket = await page.evaluate(async ([rid, path]) => ((await import(/* @vite-ignore */ path)) as MockModule).sharedMockSignupApi().control.ticketOf(rid), [id, MOCK_MODULE] as const)
    await dialog.locator('[data-admin-signup-reset-submit]').click()
    const linkDialog = page.locator('[data-admin-signup-link]')
    const url = linkDialog.getByRole('textbox', { name: 'Set-up link' })
    await expect(url).toHaveValue(/#t=/, { timeout: 20_000 })
    const freshTicket = /#t=(.+)$/.exec(await url.inputValue())![1]!
    await linkDialog.locator('[data-admin-signup-link-done]').click()
    await expect(row).toHaveAttribute('data-state', 'approved')

    const after = await adminApi.request<{ Policy: { IsDisabled: boolean; InvalidLoginAttemptCount: number } }>('GET', `/Users/${victim.id}`)
    expect(after.Policy).toMatchObject({ IsDisabled: false, InvalidLoginAttemptCount: 0 })
    // the person's side: the asking device's ticket no longer works; the owner's link claims a password that signs in
    // to Jellyfin (that session is signed out again)
    const claims = await page.evaluate(
      async ([oldTicket, newTicket, path]) => {
        const api = ((await import(/* @vite-ignore */ path)) as MockModule).sharedMockSignupApi()
        const old = await api.claim(oldTicket!).then(
          () => 'claimed',
          () => 'refused',
        )
        return { old, password: (await api.claim(newTicket)).oneTimePassword }
      },
      [askingTicket, freshTicket, MOCK_MODULE] as const,
    )
    expect(claims.old).toBe('refused')
    const password = claims.password
    const base = assertThrowaway(testServerEnv().url)
    const auth = (token?: string) => `MediaBrowser Client="wholphin-e2e", Device="e2e", DeviceId="${e2eDeviceId('reset-check')}", Version="1"${token ? `, Token="${token}"` : ''}`
    const res = await fetch(`${base}/Users/AuthenticateByName`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: auth() }, body: JSON.stringify({ Username: victim.name, Pw: password }) })
    expect(res.status).toBe(200)
    const token = ((await res.json()) as { AccessToken: string }).AccessToken
    await fetch(`${base}/Sessions/Logout`, { method: 'POST', headers: { Authorization: auth(token) } })
  })
})
