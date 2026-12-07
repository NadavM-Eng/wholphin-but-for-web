// Admin Maintenance and Network against the test server (boards M-Tasks, M-Task, M-Trigger, M-Backups, M-Logs, M-LogViewer, N-Network, N-Review): the task table and a task's page, a trigger added and removed for real (the old triggers put back), Run now, a backup and a restore answered in the browser (nothing is created or restored), the logs and the viewer, and one harmless network setting saved through the review and put back.
import { TAG, expect, test } from '../fixtures'

interface Task {
  Id: string
  Name: string
  Category: string
  IsHidden?: boolean
  Triggers?: unknown[]
}

test.describe('Scheduled tasks', () => {
  test('one table sorted by category, search, a row opens the task; Run now sends one request (answered in the browser)', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    const tasks = (await adminApi.request<Task[]>('GET', '/ScheduledTasks')).filter((x) => !x.IsHidden)
    const started: string[] = []
    await page.route(/\/ScheduledTasks\/Running\/[0-9a-f]+$/, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback()
      started.push(new URL(route.request().url()).pathname)
      await route.fulfill({ status: 204, body: '' })
    })
    await app.goto('/admin/maintenance/tasks')
    const root = app.pageRoot
    await expect(root.locator('[data-admin-tab="tasks"]')).toHaveAttribute('aria-current', 'page')
    await expect(root.locator('[data-admin-figure="tasks"] [data-tile-number]')).toHaveText(String(tasks.length))
    await expect(root.locator('[data-admin-task]')).toHaveCount(tasks.length)
    await expect(root.locator('[data-admin-table="tasks"] th[data-admin-col="category"]')).toHaveAttribute('aria-sort', 'ascending')

    const one = tasks.find((x) => x.Category === 'Maintenance') ?? tasks[0]!
    await root.getByRole('textbox', { name: 'Search tasks' }).fill(one.Name)
    await expect(root.locator(`[data-admin-task="${one.Id}"]`)).toBeVisible()
    await root.locator(`[data-admin-task="${one.Id}"]`).hover()
    await root.locator(`[data-admin-task="${one.Id}"] [data-admin-task-action="run"]`).click()
    await expect.poll(() => started).toEqual([`/ScheduledTasks/Running/${one.Id}`])

    await root.locator(`[data-admin-task="${one.Id}"] td`).nth(2).click()
    await expect(page).toHaveURL(new RegExp(`/admin/maintenance/tasks/${one.Id}`))
    await expect(app.pageRoot.locator('[data-admin-panel="about"]')).toBeVisible()
  })

  test('a trigger is added through the dialog and removed again (saved at once; the old triggers are put back)', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    const tasks = (await adminApi.request<Task[]>('GET', '/ScheduledTasks')).filter((x) => !x.IsHidden)
    const task = tasks.find((x) => x.Category === 'Maintenance') ?? tasks[0]!
    const before = (await adminApi.request<Task>('GET', `/ScheduledTasks/${task.Id}`)).Triggers ?? []
    adminApi.track(`triggers of ${task.Name}`, async () => void (await adminApi.request('POST', `/ScheduledTasks/${task.Id}/Triggers`, { body: before })))
    await app.goto(`/admin/maintenance/tasks/${task.Id}`)
    const root = app.pageRoot
    await root.locator('[data-admin-action="add-trigger"]').click()
    const dialog = page.locator('[data-admin-trigger-dialog]')
    await dialog.locator('[data-admin-select="trigger-kind"]').click()
    await page.getByRole('listbox').getByRole('option', { name: 'Weekly' }).click()
    await dialog.locator('[data-admin-time="trigger-at"]').fill('4:30 am')
    await dialog.locator('[data-admin-time="trigger-at"]').press('Enter')
    await dialog.locator('[data-admin-trigger-save]').click()
    await expect.poll(async () => ((await adminApi.request<Task>('GET', `/ScheduledTasks/${task.Id}`)).Triggers ?? []).length).toBe(before.length + 1)
    const added = ((await adminApi.request<{ Triggers: { Type: string; TimeOfDayTicks: number }[] }>('GET', `/ScheduledTasks/${task.Id}`)).Triggers ?? []).at(-1)!
    expect(added).toMatchObject({ Type: 'WeeklyTrigger', TimeOfDayTicks: 4.5 * 3600 * 10_000_000 })

    const rows = root.locator('[data-admin-trigger]')
    await rows.last().hover()
    await rows.last().locator('[data-admin-trigger-action="remove"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click()
    await expect.poll(async () => ((await adminApi.request<Task>('GET', `/ScheduledTasks/${task.Id}`)).Triggers ?? []).length).toBe(before.length)
  })
})

test.describe('Backups and logs', () => {
  test('a backup and a restore are only asked for (answered in the browser): restore needs the typed word', { tag: [TAG.admin] }, async ({ app, page }) => {
    const sent: string[] = []
    const manifest = { ServerVersion: '10.11.11', BackupEngineVersion: '0.2.0', DateCreated: '2026-11-23T03:00:00Z', Path: '/config/data/backups/backup-invented.zip', Options: { Metadata: true, Subtitles: true, Trickplay: false, Database: true } }
    await page.route(/\/Backup(\/|\?|$)/, async (route) => {
      const r = route.request()
      const path = new URL(r.url()).pathname
      if (r.method() === 'GET' && path.endsWith('/Backup')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([manifest]) })
      if (r.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(manifest) })
      sent.push(`${r.method()} ${path} ${r.postData() ?? ''}`)
      return route.fulfill({ status: path.endsWith('Create') ? 200 : 204, contentType: 'application/json', body: path.endsWith('Create') ? JSON.stringify(manifest) : '' })
    })
    await app.goto('/admin/maintenance/backups')
    const root = app.pageRoot
    await root.locator('[data-admin-check="trickplay"]').check()
    await root.locator('[data-admin-action="create-backup"]').click()
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0]).toContain('POST /Backup/Create')
    expect(sent[0]).toContain('"Trickplay":true')

    const row = root.locator('[data-admin-backup]').first()
    await row.hover()
    await row.locator('[data-admin-backup-action="details"]').click()
    await expect(page.locator('[data-admin-backup-details]')).toContainText('10.11.11')
    await page.keyboard.press('Escape')
    await row.hover()
    await row.locator('[data-admin-backup-action="restore"]').click()
    const confirm = page.locator('[data-admin-restore-backup]')
    const go = confirm.locator('[data-admin-confirm-ok]')
    await expect(go).toHaveAttribute('aria-disabled', 'true')
    await confirm.getByRole('textbox').fill('restore')
    await go.click()
    await expect.poll(() => sent.length).toBe(2)
    expect(sent[1]).toContain('POST /Backup/Restore')
    expect(sent[1]).toContain('backup-invented.zip')
  })

  test('the logs list opens the viewer: level chips, a search with its count, the newest lines', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin/maintenance/logs')
    const root = app.pageRoot
    const file = root.locator('[data-admin-log-file^="log_"]').first()
    await expect(file).toBeVisible()
    await file.click()
    await expect(page).toHaveURL(/\/admin\/maintenance\/logs\/log_/)
    const lines = app.pageRoot.locator('[data-admin-log-lines] [data-log-entry]')
    // all levels, then a search that hits something every log has
    await app.pageRoot.getByRole('button', { name: /^All/ }).click()
    await expect(lines.first()).toBeVisible()
    await app.pageRoot.getByRole('textbox', { name: 'Search the log' }).fill('Jellyfin')
    await expect(app.pageRoot.locator('[role="status"]').filter({ hasText: / of \d+/ }).first()).toBeVisible()
    await expect(lines.locator('mark').first()).toBeVisible()
  })
})

test.describe('Network', () => {
  test('a change is saved only through the review; a risky one waits for the tick; the setting is put back', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    const before = (await adminApi.snapshotConfig('network')) as { VirtualInterfaceNames?: string[]; KnownProxies?: string[] }
    await app.goto('/admin/network')
    const root = app.pageRoot
    await expect(root.locator('[data-admin-network-warning]')).toBeVisible()

    // a risky one (known proxies): the review lists it and Save waits for the tick; Back leaves it unsaved
    await root.locator('[data-admin-field="KnownProxies"] input').fill('192.0.2.10')
    await root.locator('[data-admin-save]').click()
    const review = page.locator('[data-admin-network-review]')
    await expect(review.locator('[data-admin-network-change="KnownProxies"]')).toContainText('192.0.2.10')
    await expect(review.locator('[data-admin-network-save]')).toHaveAttribute('aria-disabled', 'true')
    await review.locator('[data-admin-check="reachable"]').check()
    await expect(review.locator('[data-admin-network-save]')).not.toHaveAttribute('aria-disabled', 'true')
    await review.getByRole('button', { name: 'Back to the page' }).click()
    await root.locator('[data-admin-discard]').click()

    // a harmless one (virtual interface names, needs a restart): saved
    const names = [...(before.VirtualInterfaceNames ?? []), 'invented0']
    await root.locator('[data-admin-field="VirtualInterfaceNames"] input').fill(names.join(', '))
    await root.locator('[data-admin-save]').click()
    await expect(review).toContainText('Needs a restart')
    await review.locator('[data-admin-network-save]').click()
    await expect(review).toHaveCount(0)
    await expect.poll(async () => (await adminApi.request<{ VirtualInterfaceNames?: string[] }>('GET', '/System/Configuration/network')).VirtualInterfaceNames).toEqual(names)
    const after = await adminApi.request<{ KnownProxies?: string[] }>('GET', '/System/Configuration/network')
    expect(after.KnownProxies ?? []).toEqual(before.KnownProxies ?? [])
  })
})
