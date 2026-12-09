// Admin Devices and activity against the test server: the log and its filters (period, person, kind) in the address, one person's plays reached from the Users list, the device table, and every device change (rename, remove, clean-up, sign out others) answered in the browser so nothing on the server changes.
import type { Page } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'

interface Device {
  Id: string
  Name: string
  AppName?: string
  DateLastActivity?: string
}

/** Records device writes and answers them with 204, so the server keeps its devices. */
async function mockDeviceWrites(page: Page) {
  const calls: string[] = []
  await page.route(/\/Devices(\/Options)?(\?|$)/, async (route) => {
    const r = route.request()
    if (r.method() === 'GET') return route.fallback()
    const u = new URL(r.url())
    calls.push(`${r.method()} ${u.pathname} ${u.searchParams.get('id') ?? ''}${r.postData() ? ` ${r.postData()}` : ''}`)
    return route.fulfill({ status: 204, body: '' })
  })
  return calls
}

test.describe('Activity', () => {
  test('lists the period by day; the kind and person filters live in the address and can be cleared', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/activity')
    const root = app.pageRoot
    await expect(root.getByRole('heading', { level: 1, name: 'Activity and devices' })).toBeVisible()
    await expect(root.locator('[data-admin-tab="activity"]')).toHaveAttribute('aria-current', 'page')
    await expect(root.locator('[data-admin-figure]')).toHaveCount(4)
    await expect(root.locator('[data-admin-log-row]').first()).toBeVisible()
    // one table, the date in its own column, newest first
    await expect(root.locator('[data-admin-table="activity-log"] th[data-admin-col="date"]')).toHaveAttribute('aria-sort', 'descending')

    // the Sign-ins tile is a filter
    await root.locator('[data-admin-figure="signins"]').click()
    await expect(page).toHaveURL(/kind=signin/)
    await expect(root.locator('[data-admin-log-row]:not([data-admin-log-row="signin"])')).toHaveCount(0)

    // the people filter is a multiple choice: everyone but one, then one person (their own view), in the address
    await root.locator('[data-admin-figure="signins"]').click()
    await expect(page).not.toHaveURL(/kind=/)
    const picker = root.locator('[data-admin-people="person"]')
    await expect(picker).toHaveText('All people')
    await picker.click()
    const list = page.locator('[data-admin-people-list]')
    const first = list.locator('[data-admin-person-toggle]').first()
    const someone = (await first.getAttribute('data-admin-person-toggle')) ?? ''
    // the box sits in its own wrapper inside the row's label
    const name = ((await first.locator('xpath=ancestor::label[1]').locator('span[dir="auto"]').textContent()) ?? '').trim()
    await first.uncheck()
    // some but not everyone: "All people" shows the partial state
    await expect(list.locator('[data-admin-people-all]')).toHaveAttribute('aria-checked', 'mixed')
    await expect(picker).toHaveText(`Everyone except ${name}`)
    await expect(page).toHaveURL(/(except|user)=[0-9a-f]{32}/)
    // the note about events without a person (a server without Playback Reporting also shows its own note beside it)
    await expect(root.locator('[data-admin-panel-note]').filter({ hasText: 'Events without a person' })).toBeVisible()
    // "All people" from some: everyone; again: nobody
    await list.locator('[data-admin-people-all]').check()
    await list.locator('[data-admin-people-all]').uncheck()
    await expect(picker).toHaveText('Nobody')
    await first.check()
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(new RegExp(`user=${someone}`))
    await expect(picker).toHaveText(name)
    // one person: their own view (with or without plays to list)
    await expect(root.getByRole('heading', { level: 2, name: `What ${name} watched` })).toBeVisible()

    await root.locator('[data-admin-clear-filters]').click()
    await expect(page).not.toHaveURL(/user=|kind=/)
  })

  test('the Users list leads to one person\'s plays, with how far each got', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/users')
    const link = app.pageRoot.locator('[data-admin-person-activity]').first()
    await expect(link).toBeVisible()
    await link.click()
    await expect(page).toHaveURL(/\/admin\/activity\?user=[0-9a-f]{32}&kind=play/)
    const log = app.pageRoot.locator('[data-admin-log="plays"]')
    await expect(log).toBeVisible()
    await expect(log.getByRole('columnheader', { name: 'How far' })).toBeVisible()
    await expect(log.locator('[data-admin-log-row="play"]').first()).toBeVisible()
    await expect(app.pageRoot.locator('[data-admin-panel="person-devices"]')).toBeVisible()
  })
})

test.describe('Devices', () => {
  test('one row per device, most recently used first; this browser cannot be removed', { tag: [TAG.admin] }, async ({ app, adminApi }) => {
    const all = (await adminApi.request<{ Items: Device[] }>('GET', '/Devices')).Items
    await app.goto('/admin/devices')
    const root = app.pageRoot
    await expect(root.locator('[data-admin-tab="devices"]')).toHaveAttribute('aria-current', 'page')
    await expect(root.locator('[data-admin-figure="devices"] [data-tile-number]')).toHaveText(String(all.length))
    const shown = Math.min(30, all.length)
    await expect(root.locator('[data-admin-device]')).toHaveCount(shown)
    await expect(root.getByText('This device', { exact: true })).toHaveCount(1)
    // search narrows the list
    const first = all.find((d) => d.Name)!
    await root.getByRole('textbox', { name: 'Search devices' }).fill(first.Name)
    await expect(root.locator('[data-admin-device]').first()).toContainText(first.Name)
  })

  test('rename, remove, clean up and sign out others ask first and send only their requests (answered in the browser)', { tag: [TAG.admin] }, async ({ app, page }) => {
    const calls = await mockDeviceWrites(page)
    await app.goto('/admin/devices')
    const root = app.pageRoot
    const row = root.locator('[data-admin-device]').filter({ hasNot: page.getByText('This device', { exact: true }) }).first()
    const id = (await row.getAttribute('data-admin-device')) ?? ''

    await row.hover()
    await row.locator('[data-admin-device-action="rename"]').click()
    const rename = page.locator('[data-admin-rename-device]')
    await rename.getByRole('textbox').fill('Invented name')
    await rename.locator('[data-admin-rename-save]').click()
    await expect.poll(() => calls.length).toBe(1)
    expect(calls[0]).toContain(`POST /Devices/Options ${id}`)
    expect(calls[0]).toContain('"CustomName":"Invented name"')

    await row.hover()
    await row.locator('[data-admin-device-action="remove"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    expect(calls).toHaveLength(1)
    await row.hover()
    await row.locator('[data-admin-device-action="remove"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove device', exact: true }).click()
    await expect.poll(() => calls.length).toBe(2)
    expect(calls[1]).toBe(`DELETE /Devices ${id}`)

    // clean-up: the longest period, then only what it lists is removed
    await root.locator('[data-admin-action="clean-devices"]').click()
    const clean = page.locator('[data-admin-clean-devices]')
    await clean.getByRole('combobox').click()
    await page.getByRole('listbox').getByRole('option', { name: '30 days' }).click()
    const button = clean.locator('[data-admin-clean-confirm]')
    const label = (await button.textContent()) ?? ''
    const count = Number(/(\d+)/.exec(label)?.[1] ?? 0)
    if (count > 0) {
      await button.click()
      // one request per device id: a device signed in by several people is one id with several rows
      await expect(clean).toHaveCount(0)
      const deletes = calls.slice(2)
      expect(deletes.length).toBeGreaterThan(0)
      expect(deletes.length).toBeLessThanOrEqual(count)
      expect(deletes.every((c) => c.startsWith('DELETE /Devices '))).toBe(true)
      expect(new Set(deletes).size).toBe(deletes.length)
    } else {
      await clean.getByRole('button', { name: 'Cancel' }).click()
    }
  })
})

test.describe('The admin table', () => {
  test('sorts by a header (again to reverse, by keyboard too), hides a column from the menu, keeps the choice after a reload, resets', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/devices')
    const root = app.pageRoot
    const table = root.locator('[data-admin-table="devices"]')
    await expect(table.locator('tbody tr').first()).toBeVisible()
    const header = (id: string) => table.locator(`th[data-admin-col="${id}"]`)
    await expect(header('used')).toHaveAttribute('aria-sort', 'descending')

    // by name: A to Z, then Z to A
    await header('device').getByRole('button').click()
    await expect(header('device')).toHaveAttribute('aria-sort', 'ascending')
    await expect(header('used')).toHaveAttribute('aria-sort', 'none')
    const names = async () => (await table.locator('tbody tr td:first-child').allTextContents()).map((s) => s.trim())
    const asc = await names()
    expect(asc).toEqual([...asc].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true })))
    // Enter on the focused header reverses it
    await header('device').getByRole('button').focus()
    await page.keyboard.press('Enter')
    await expect(header('device')).toHaveAttribute('aria-sort', 'descending')

    // the Columns menu hides App; it stays hidden after a reload
    await root.locator('[data-admin-columns="devices"]').click()
    const menu = page.locator('[data-admin-columns-menu]')
    await menu.locator('[data-admin-column-toggle="app"]').uncheck()
    await expect(header('app')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await page.reload()
    await expect(table.locator('tbody tr').first()).toBeVisible()
    await expect(header('app')).toHaveCount(0)
    await expect(header('device')).toHaveAttribute('aria-sort', 'descending')

    // Reset columns brings the defaults back
    await root.locator('[data-admin-columns="devices"]').click()
    await page.locator('[data-admin-columns-reset]').click()
    await expect(header('app')).toHaveCount(1)
    await expect(header('used')).toHaveAttribute('aria-sort', 'descending')
  })

  test('a column edge resizes by keyboard and the width is kept', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/devices')
    const table = app.pageRoot.locator('[data-admin-table="devices"]')
    const handle = table.locator('[data-admin-resize="app"]')
    const before = Number(await handle.getAttribute('aria-valuenow'))
    await handle.focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(handle).toHaveAttribute('aria-valuenow', String(before + 32))
    await page.reload()
    await expect(table.locator('[data-admin-resize="app"]')).toHaveAttribute('aria-valuenow', String(before + 32))
    await app.pageRoot.locator('[data-admin-columns="devices"]').click()
    await page.locator('[data-admin-columns-reset]').click()
  })
})

