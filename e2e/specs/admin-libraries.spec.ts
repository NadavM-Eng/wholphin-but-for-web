// Admin Libraries (design D): the list against the test server; one throwaway library (wholphin-e2e-*, no media, never scanned) taken through the pages for real: added, options saved, renamed, a folder added and removed, then removed by its typed name; the defaults page saved and restored; Scan all with a MOCKED answer.
import { TAG, expect, test } from '../fixtures'

interface Folder {
  Name: string
  ItemId: string
  Locations?: string[]
  LibraryOptions?: Record<string, unknown>
}

test.describe('Libraries list', () => {
  test('lists every library with the defaults link and the side panels', { tag: [TAG.admin] }, async ({ app, adminApi }) => {
    const all = await adminApi.request<Folder[]>('GET', '/Library/VirtualFolders')
    await app.goto('/admin/libraries')
    const root = app.pageRoot
    await expect(root.getByRole('heading', { level: 1, name: 'Libraries' })).toBeVisible()
    await expect(root.locator('[data-admin-library]')).toHaveCount(all.length)
    await expect(root.locator('[data-admin-figure="libraries"] [data-tile-number]')).toHaveText(String(all.length))
    await expect(root.locator('[data-admin-library-defaults]')).toBeVisible()
    await expect(root.getByRole('heading', { level: 2, name: 'Last library scan' })).toBeVisible()
  })

  test('every count is of items on disk, as the server-wide counts are (no missing-episode placeholders)', { tag: [TAG.admin] }, async ({ app, page }) => {
    const queries: URL[] = []
    page.on('request', (r) => {
      const u = new URL(r.url())
      if (/\/Items$/.test(u.pathname) && u.searchParams.get('limit') === '0' && u.searchParams.get('parentId')) queries.push(u)
    })
    await app.goto('/admin/libraries')
    await expect(app.pageRoot.locator('[data-admin-library]').first()).toBeVisible()
    await expect.poll(() => queries.length).toBeGreaterThan(0)
    for (const u of queries) expect(u.searchParams.getAll('excludeLocationTypes')).toContain('Virtual')
  })

  test('Scan all libraries asks first; confirming sends one POST (mocked)', { tag: [TAG.admin] }, async ({ app, page }) => {
    const sent: string[] = []
    await page.route(/\/Library\/Refresh$/, async (route) => {
      sent.push(route.request().method())
      await route.fulfill({ status: 204, body: '' })
    })
    await app.goto('/admin/libraries')
    const root = app.pageRoot
    await root.locator('[data-admin-action="scan-all"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    expect(sent).toEqual([])
    await root.locator('[data-admin-action="scan-all"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Scan', exact: true }).click()
    await expect.poll(() => sent).toEqual(['POST'])
  })
})

test.describe('One library, for real on the test server', () => {
  test('add (no folders), save options, rename, add and remove a folder, remove the library', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    test.setTimeout(360_000)
    const name = adminApi.name('lib')
    const renamed = `${name}-b`
    adminApi.track(`library ${name}`, async () => {
      const left = (await adminApi.request<Folder[]>('GET', '/Library/VirtualFolders')).filter((f) => f.Name === name || f.Name === renamed)
      for (const f of left) await adminApi.request('DELETE', '/Library/VirtualFolders', { query: { name: f.Name, refreshLibrary: false } })
    })
    // the list can answer 404 for a moment while the server refreshes after a rename; a poll asks again
    const find = async (n: string) => {
      try {
        return (await adminApi.request<Folder[]>('GET', '/Library/VirtualFolders')).find((f) => f.Name === n)
      } catch {
        return undefined
      }
    }

    // add: Movies, no folder (so nothing is scanned)
    await app.goto('/admin/libraries')
    const root = app.pageRoot
    await root.locator('[data-admin-action="add-library"]').click()
    const dialog = page.locator('[data-admin-add-library]')
    await dialog.locator('[data-admin-library-type="movies"]').click()
    await dialog.getByRole('textbox', { name: 'Display name' }).fill(name)
    await dialog.locator('[data-admin-add-library-submit]').click()
    await expect(root.getByRole('heading', { level: 1, name })).toBeVisible()
    const created = (await find(name))!
    expect(created.Locations ?? []).toEqual([])
    const realtimeBefore = created.LibraryOptions?.EnableRealtimeMonitor === true

    // an option through the Save bar
    await root.locator('[data-admin-field="EnableRealtimeMonitor"] [role="switch"]').click()
    const bar = root.locator('[data-admin-save-bar]')
    await expect(bar).toContainText('real-time monitoring')
    await bar.locator('[data-admin-save]').click()
    await expect(bar).toHaveCount(0)
    await expect.poll(async () => (await find(name))?.LibraryOptions?.EnableRealtimeMonitor === true).toBe(!realtimeBefore)

    // rename: its dialog says a scan follows, then acts at once
    await root.locator('[data-admin-row-action="rename"]').click()
    const renaming = page.locator('[data-admin-rename-library]')
    await expect(renaming).toContainText('scanned again')
    await renaming.getByRole('textbox').fill(renamed)
    await renaming.locator('[data-admin-rename-library-go]').click()
    await expect.poll(async () => (await find(renamed)) != null).toBe(true)
    await expect(root.getByRole('heading', { level: 1, name: renamed })).toBeVisible()

    // a folder: picked in the browser (the server's /tmp), added without a scan, then removed after a confirmation
    await root.locator('[data-admin-action="add-folder"]').click()
    const browser = page.locator('[data-admin-add-folder] [data-admin-folder-browser]')
    await browser.getByRole('textbox', { name: 'Folder path' }).fill('/tmp')
    await browser.locator('[data-admin-pick-folder]').click()
    await expect.poll(async () => (await find(renamed))?.Locations ?? []).toEqual(['/tmp'])
    await root.locator('[data-admin-folder="/tmp"] [data-admin-row-action="remove-folder"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
    await expect.poll(async () => (await find(renamed))?.Locations ?? []).toEqual([])

    // remove the library: the typed name unlocks the button
    await root.locator('[data-admin-danger="remove-library"] button').click()
    const confirm = page.getByRole('dialog')
    const remove = confirm.getByRole('button', { name: 'Remove library' })
    await expect(remove).toBeDisabled()
    await confirm.getByRole('textbox').fill(renamed)
    await remove.click()
    await expect(page).toHaveURL(/\/admin\/libraries$/)
    await expect.poll(async () => (await adminApi.request<Folder[]>('GET', '/Library/VirtualFolders').catch(() => null))?.some((f) => f.Name === renamed)).toBe(false)

    // the rename's refresh started a library scan: let it finish, so the server is settled for the next test
    await expect
      .poll(async () => (await adminApi.request<{ Key: string; State: string }[]>('GET', '/ScheduledTasks').catch(() => [])).find((t) => t.Key === 'RefreshLibrary')?.State ?? 'Idle', {
        timeout: 240_000,
        intervals: [3000],
      })
      .toBe('Idle')
  })

  test('Add library: Cancel sends nothing; a taken name is refused', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    const all = await adminApi.request<Folder[]>('GET', '/Library/VirtualFolders')
    const posts: string[] = []
    page.on('request', (r) => {
      if (r.method() === 'POST' && /VirtualFolders/.test(r.url())) posts.push(r.url())
    })
    await app.goto('/admin/libraries')
    const root = app.pageRoot
    await root.locator('[data-admin-action="add-library"]').click()
    const dialog = page.locator('[data-admin-add-library]')
    if (all[0]) {
      await dialog.getByRole('textbox', { name: 'Display name' }).fill(all[0].Name)
      await expect(dialog).toContainText('There is already a library with this name.')
      await expect(dialog.locator('[data-admin-add-library-submit]')).toBeDisabled()
    }
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    expect(posts).toEqual([])
  })
})

test.describe('Defaults for all libraries', () => {
  test('a display setting saves through the bar (the configuration is restored afterwards)', { tag: [TAG.admin] }, async ({ app, adminApi }) => {
    const before = (await adminApi.snapshotConfig('system')) as { EnableGroupingShowsIntoCollections?: boolean }
    await app.goto('/admin/libraries/defaults')
    const root = app.pageRoot
    await expect(root.getByRole('heading', { level: 1, name: 'Defaults for all libraries' })).toBeVisible()
    await root.locator('[data-admin-field="EnableGroupingShowsIntoCollections"] [role="switch"]').click()
    const bar = root.locator('[data-admin-save-bar]')
    await expect(bar).toContainText('group shows into collections')
    await bar.locator('[data-admin-save]').click()
    await expect(bar).toHaveCount(0)
    await expect
      .poll(async () => (await adminApi.request<{ EnableGroupingShowsIntoCollections?: boolean }>('GET', '/System/Configuration')).EnableGroupingShowsIntoCollections === true)
      .toBe(!(before.EnableGroupingShowsIntoCollections === true))
  })
})
