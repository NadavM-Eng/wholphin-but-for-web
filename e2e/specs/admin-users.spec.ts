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

    await root.getByRole('combobox', { name: 'Show' }).click()
    await page.getByRole('listbox', { name: 'Show' }).getByRole('option', { name: 'Administrators' }).click()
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

    // administrator: asks, then is saved at once (board S-Overview-Users), not with the Save bar; and back
    await root.locator('[data-admin-row-action="admin"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Make administrator' }).click()
    await expect.poll(async () => (await get())!.Policy.IsAdministrator).toBe(true)
    await expect(bar).toHaveCount(0)
    await root.locator('[data-admin-row-action="admin"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove administrator' }).click()
    await expect.poll(async () => (await get())!.Policy.IsAdministrator).toBe(false)

    // password: a throwaway value, set then removed (each acts at once)
    const throwaway = `e2e-${Math.random().toString(36).slice(2)}-Aa1`
    await root.locator('[data-admin-row-action="set-password"]').click()
    const pw = page.locator('[data-admin-password]')
    await pw.getByLabel('New password').fill(throwaway)
    await pw.getByLabel('Repeat it').fill(throwaway)
    await pw.getByRole('button', { name: 'Set password' }).click()
    await expect.poll(async () => (await get())!.HasPassword).toBe(true)
    await root.locator('[data-admin-row-action="remove-password"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
    await expect.poll(async () => (await get())!.HasPassword).toBe(false)

    // a picture: chosen, placed in the round crop (board S-Overview-Users), saved; then removed
    await root.locator('[data-admin-action="upload-picture"]').click()
    const pic = page.locator('[data-admin-picture-dialog]')
    await pic.locator('[data-admin-picture-input]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG })
    await expect(pic.locator('[data-admin-picture-crop]')).toBeVisible()
    await pic.locator('[data-admin-picture-crop]').focus()
    await page.keyboard.press('+')
    await pic.locator('[data-admin-picture-save]').click()
    await expect(pic).toHaveCount(0)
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

  test('your own account cannot be deleted, disabled or demoted: the panel says so', { tag: [TAG.admin] }, async ({ app, adminApi, page }) => {
    // the suite's admin session and the fixture sign in as the same administrator
    const me = await adminApi.request<UserJson>('GET', '/Users/Me')
    await app.goto(`/admin/users/${me.Id}`)
    const root = app.pageRoot
    await expect(root.locator('[data-admin-danger="delete-user"]')).toContainText('You cannot delete the account you are signed in with.')
    const refused = page.locator('[data-admin-self-refused]')
    await root.locator('[data-admin-danger="delete-user"] button').click()
    await expect(refused).toContainText('You cannot do this to yourself')
    await refused.getByRole('button', { name: 'Close' }).first().click()
    await expect(refused).toHaveCount(0)
    await root.locator('[data-admin-row-action="admin"]').click()
    await expect(refused).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(root.locator('[data-admin-field="IsDisabled"] [role="switch"]')).toHaveAttribute('aria-disabled', 'true')
  })
})

test.describe('The admin drop-down', () => {
  test('opens a list with a check on the choice; keyboard: arrows, typing to jump, Enter, Escape; a click outside closes', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/users')
    const trigger = app.pageRoot.getByRole('combobox', { name: 'Show' })
    await expect(trigger).toHaveText('All users')
    await trigger.focus()
    await page.keyboard.press('ArrowDown')
    const list = page.getByRole('listbox', { name: 'Show' })
    await expect(list).toBeVisible()
    await expect(list.getByRole('option', { name: 'All users' })).toHaveAttribute('aria-selected', 'true')
    // typing jumps, Enter chooses and closes, focus returns to the trigger
    await page.keyboard.type('dis')
    await page.keyboard.press('Enter')
    await expect(list).toHaveCount(0)
    await expect(trigger).toHaveText('Disabled')
    await expect(trigger).toBeFocused()
    await expect(page).toHaveURL(/show=disabled/)
    // Escape closes without choosing, and stays on the page
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Escape')
    await expect(list).toHaveCount(0)
    await expect(trigger).toHaveText('Disabled')
    await expect(page).toHaveURL(/\/admin\/users/)
    // a click outside closes it
    await trigger.click()
    await expect(list).toBeVisible()
    await page.mouse.click(5, 400)
    await expect(list).toHaveCount(0)
  })
})

test.describe('Last watched and the display menu', () => {
  test('the list names what each person watched last and links to it; the user page lists recent plays', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/users')
    const root = app.pageRoot
    await expect(root.getByRole('columnheader', { name: 'Last watched' })).toBeVisible()
    // the test server has plays (Playback Reporting): at least one row names an item that is still there
    const watcher = root.locator('[data-admin-user]', { has: page.locator('[data-admin-watched-item]') }).first()
    await expect(watcher).toBeVisible()
    const title = watcher.locator('[data-admin-watched-item]')
    await expect(title).toHaveAttribute('href', /\/item\//)
    // the row's own link opens the account, the title's link stays separate
    await watcher.locator('a[aria-label]').click()
    await expect(page).toHaveURL(/\/admin\/users\/[0-9a-f]{32}/)
    const recent = root.locator('[data-admin-recent]')
    await expect(recent).toBeVisible()
    await expect(recent.locator('li').first()).toBeVisible()
  })

  test('Lines between rows is off by default, turns on from the Display menu, and stays on after a reload', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/users')
    const layout = page.locator('[data-admin-layout]')
    await expect(page.locator('[data-admin-user]').first()).toBeVisible()
    await expect(layout).not.toHaveAttribute('data-admin-row-lines', /.*/)
    const button = app.pageRoot.locator('[data-admin-action="display"]')
    await button.click()
    const item = page.getByRole('menuitemcheckbox', { name: /Lines between rows/ })
    await expect(item).toHaveAttribute('aria-checked', 'false')
    await item.click()
    await expect(item).toHaveAttribute('aria-checked', 'true')
    await expect(layout).toHaveAttribute('data-admin-row-lines', /.*/)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(button).toBeFocused()
    // a line between the first two rows
    const second = page.locator('[data-admin-user]').nth(1)
    expect(await second.evaluate((el) => getComputedStyle(el).borderTopWidth)).not.toBe('0px')
    await page.reload()
    await expect(layout).toHaveAttribute('data-admin-row-lines', /.*/)
    // turned off again, so other tests see the default
    await button.click()
    await page.getByRole('menuitemcheckbox', { name: /Lines between rows/ }).click()
    await expect(layout).not.toHaveAttribute('data-admin-row-lines', /.*/)
  })
})
