// Admin Users (design D): the list against the test server (search, filters in the address), then one throwaway user (wholphin-e2e-*) taken through the whole page for real: add, policy edits through the Save bar, administrator and back, password set and removed, a picture, and delete with the typed name. Nothing else on the server is changed.
import { TAG, expect, test } from '../fixtures'

/** A 1x1 PNG, for the picture upload. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

interface UserJson {
  Id: string
  Name: string
  HasPassword?: boolean
  PrimaryImageTag?: string | null
  Policy: Record<string, unknown>
}

test.describe('Users list', () => {
  test('shows the accounts with tiles; search and the Show filter narrow it; the filter lives in the address', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    const all = await adminApi.request<UserJson[]>('GET', '/Users')
    await app.goto('/admin/users')
    const root = app.pageRoot
    await expect(root.getByRole('heading', { level: 1, name: 'Users' })).toBeVisible()
    await expect(root.locator('[data-admin-figure]')).toHaveCount(4)
    await expect(root.locator('[data-admin-figure="users"] [data-tile-number]')).toHaveText(String(all.length))
    await expect(root.locator('[data-admin-user]')).toHaveCount(all.length)

    const someone = all.find((u) => !u.Policy.IsAdministrator)!
    await root.getByRole('textbox', { name: 'Search users' }).fill(someone.Name.slice(0, 4).toUpperCase())
    await expect(root.locator('[data-admin-user]').filter({ hasText: someone.Name })).toHaveCount(1)
    await root.getByRole('textbox', { name: 'Search users' }).fill('')

    await root.getByRole('combobox', { name: 'Show' }).selectOption('admins')
    await expect(page).toHaveURL(/show=admins/)
    const admins = all.filter((u) => u.Policy.IsAdministrator).length
    await expect(root.locator('[data-admin-user]')).toHaveCount(admins)
    // the tile does the same
    await root.locator('[data-admin-figure="users"]').click()
    await expect(root.locator('[data-admin-user]')).toHaveCount(all.length)
  })
})

test.describe('One user, for real on the test server', () => {
  test('add, edit through the Save bar, administrator and back, password, picture, delete', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    test.setTimeout(120_000)
    const name = adminApi.name('user')
    // removed by the test itself; this only catches a failure half-way (a missing user is fine)
    adminApi.track(`user ${name}`, async () => {
      const left = (await adminApi.request<UserJson[]>('GET', '/Users')).find((u) => u.Name === name)
      if (left) await adminApi.request('DELETE', `/Users/${left.Id}`)
    })
    const get = async () => (await adminApi.request<UserJson[]>('GET', '/Users')).find((u) => u.Name === name)

    // add: no password, libraries restricted to the first one
    await app.goto('/admin/users')
    const root = app.pageRoot
    await root.locator('[data-admin-action="add-user"]').click()
    const dialog = page.locator('[data-admin-add-user]')
    await dialog.getByRole('textbox', { name: 'Name' }).fill(name)
    await dialog.getByRole('switch', { name: 'Access to all libraries' }).click()
    const boxes = dialog.getByRole('checkbox')
    const libCount = await boxes.count()
    for (let i = 1; i < libCount; i++) await boxes.nth(i).uncheck()
    await dialog.locator('[data-admin-add-user-submit]').click()
    await expect(root.getByRole('heading', { level: 1, name })).toBeVisible()
    let user = (await get())!
    expect(user.HasPassword).toBe(false)
    expect(user.Policy.EnableAllFolders).toBe(false)
    expect((user.Policy.EnabledFolders as string[]).length).toBe(libCount > 0 ? 1 : 0)

    // two policy edits: nothing is sent until Save; the bar names them
    const liveBefore = user.Policy.EnableLiveTvAccess === true
    await root.locator('[data-admin-field="EnableLiveTvAccess"] [role="switch"]').click()
    await root.locator('[data-admin-field="RemoteClientBitrateLimit"] input').fill('20')
    const bar = root.locator('[data-admin-save-bar]')
    await expect(bar).toContainText('2 changes are not saved yet')
    // the bar floats over the window's bottom: the field being edited stays above it
    const field = root.locator('[data-admin-field="RemoteClientBitrateLimit"] input')
    await expect(field).toBeFocused()
    await expect
      .poll(async () => {
        const [f, b] = await Promise.all([field.boundingBox(), bar.boundingBox()])
        return f && b ? f.y + f.height <= b.y : false
      })
      .toBe(true)
    await expect(bar).toContainText('streaming limit')
    expect((await get())!.Policy.RemoteClientBitrateLimit).toBe(user.Policy.RemoteClientBitrateLimit)
    await bar.locator('[data-admin-save]').click()
    await expect(bar).toHaveCount(0)
    user = (await get())!
    expect(user.Policy.RemoteClientBitrateLimit).toBe(20_000_000)
    expect(user.Policy.EnableLiveTvAccess).toBe(!liveBefore)
    // the providers survived the whole-object write
    expect(user.Policy.AuthenticationProviderId).toBeTruthy()

    // Discard puts the page back
    await root.locator('[data-admin-field="IsHidden"] [role="switch"]').click()
    await bar.locator('[data-admin-discard]').click()
    await expect(bar).toHaveCount(0)

    // administrator: asks, then goes into the draft; and back
    await root.locator('[data-admin-row-action="admin"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Make administrator' }).click()
    await bar.locator('[data-admin-save]').click()
    await expect.poll(async () => (await get())!.Policy.IsAdministrator).toBe(true)
    await root.locator('[data-admin-row-action="admin"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove administrator' }).click()
    await bar.locator('[data-admin-save]').click()
    await expect.poll(async () => (await get())!.Policy.IsAdministrator).toBe(false)

    // password: a throwaway value, set then removed (each acts at once)
    const throwaway = `e2e-${Math.random().toString(36).slice(2)}-Aa1`
    await root.locator('[data-admin-row-action="set-password"]').click()
    const pw = page.locator('[data-admin-password]')
    await pw.getByLabel('New password').fill(throwaway)
    await pw.getByLabel('Repeat it').fill(throwaway)
    await pw.getByRole('button', { name: 'Save password' }).click()
    await expect.poll(async () => (await get())!.HasPassword).toBe(true)
    await root.locator('[data-admin-row-action="remove-password"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
    await expect.poll(async () => (await get())!.HasPassword).toBe(false)

    // a picture, then removed
    await root.locator('[data-admin-page="user"] input[type="file"]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG })
    await expect.poll(async () => !!(await get())!.PrimaryImageTag).toBe(true)
    await root.getByRole('button', { name: 'Remove the picture' }).click()
    await expect.poll(async () => !!(await get())!.PrimaryImageTag).toBe(false)

    // delete: the typed name unlocks the button; back on the list, gone
    await root.locator('[data-admin-danger="delete-user"] button').click()
    const confirm = page.getByRole('dialog')
    const del = confirm.getByRole('button', { name: 'Delete user' })
    await expect(del).toBeDisabled()
    await confirm.getByRole('textbox').fill(name)
    await del.click()
    await expect(page).toHaveURL(/\/admin\/users$/)
    await expect.poll(async () => (await get()) == null).toBe(true)
  })

  test('your own account cannot be deleted, disabled or demoted', { tag: [TAG.admin] }, async ({ app, adminApi }) => {
    // the suite's admin session and the fixture sign in as the same administrator
    const me = await adminApi.request<UserJson>('GET', '/Users/Me')
    await app.goto(`/admin/users/${me.Id}`)
    const root = app.pageRoot
    await expect(root.locator('[data-admin-danger="delete-user"] button')).toBeDisabled()
    await expect(root.locator('[data-admin-danger="delete-user"]')).toContainText('You cannot delete the account you are signed in with.')
    await expect(root.locator('[data-admin-row-action="admin"]')).toBeDisabled()
    await expect(root.locator('[data-admin-field="IsDisabled"] [role="switch"]')).toHaveAttribute('aria-disabled', 'true')
  })
})
