// Admin Plugins against the test server (boards PL-Installed, PL-Catalogue, PL-Plugin, PL-Settings-states, PL-Repositories, S-Plugins): the installed list and its row menu, the catalogue with an install from the official repository and one from a third-party repository (both answered in the browser: nothing is installed), a plugin's page with its sealed settings frame, raw settings and versions, and the repositories (changes discarded).
import type { Page } from '@playwright/test'
import type { AdminApi } from '../fixtures/adminApi'
import { TAG, expect, test } from '../fixtures'

const PLAYBACK_REPORTING = '5c53438191a343cb907a35aa02eb9d2c'
const TMDB = 'b8715ed16c4745289ad3f72deb539cd4'
const FAKE = 'ffffffffffffffffffffffffffffff01'

/** Installs are only asked for: the POST is answered here, and the installed list then shows the plugin waiting for a restart. */
async function fakeInstalls(page: Page, adminApi: AdminApi) {
  const realPlugins = await adminApi.request<{ Id: string }[]>('GET', '/Plugins')
  const realPackages = await adminApi.request<unknown[]>('GET', '/Packages')
  const sent: string[] = []
  const added = new Map<string, { Name: string; Version: string }>()
  await page.route(/\/Packages\/Installed\//, async (route) => {
    const u = new URL(route.request().url())
    sent.push(`${u.pathname} ${u.searchParams.get('version')} ${u.searchParams.get('repositoryUrl') ?? ''}`)
    added.set(u.searchParams.get('assemblyGuid') ?? '', { Name: decodeURIComponent(u.pathname.split('/').pop() ?? ''), Version: u.searchParams.get('version') ?? '' })
    await route.fulfill({ status: 204, body: '' })
  })
  await page.route(/\/Plugins(\?|$)/, async (route) => {
    if (route.request().method() !== 'GET' || added.size === 0) return route.fallback()
    const list = [...realPlugins]
    for (const [id, p] of added) list.push({ Id: id, Name: p.Name, Version: p.Version, Status: 'Restart', CanUninstall: true } as never)
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(list) })
  })
  // a third-party package beside the official catalogue
  await page.route(/\/Packages(\?|$)/, async (route) => {
    const list = [...realPackages]
    list.push({
      name: 'Invented Extras',
      guid: FAKE,
      owner: 'community',
      category: 'General',
      description: 'An invented plugin for the test.',
      versions: [{ version: '1.0.0.0', targetAbi: '10.11.0.0', repositoryName: 'Invented testing', repositoryUrl: 'https://plugins.invented.example/manifest.json', sourceUrl: 'https://plugins.invented.example/x.zip' }],
    })
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(list) })
  })
  return sent
}

test.describe('Plugins', () => {
  test('the installed list: states, built in, the row menu keeps Uninstall greyed for a built-in plugin', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    const installed = await adminApi.request<{ Id: string }[]>('GET', '/Plugins')
    await app.goto('/admin/plugins')
    const root = app.pageRoot
    await expect(root.locator('[data-admin-tab="installed"]')).toHaveAttribute('aria-current', 'page')
    await expect(root.locator('[data-admin-plugin]')).toHaveCount(installed.length)
    const tmdb = root.locator(`[data-admin-plugin="${TMDB}"]`)
    await expect(tmdb).toContainText('Built in')
    await tmdb.locator('[data-admin-row-more]').click()
    const uninstall = page.locator('[data-admin-row-menu-item="uninstall"]')
    await expect(uninstall).toHaveAttribute('aria-disabled', 'true')
    await expect(uninstall).toContainText('built in')
    await page.keyboard.press('Escape')
  })

  test('the catalogue: install from the official repository and from a third-party one (a tick first); nothing is installed', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    const sent = await fakeInstalls(page, adminApi)
    await app.goto('/admin/plugins/catalog')
    const root = app.pageRoot
    const card = root.locator('[data-admin-package]').filter({ has: page.locator('[data-admin-plugin-install]') }).first()
    await expect(card).toBeVisible()
    await card.locator('[data-admin-plugin-install]').click()
    await page.locator('[data-admin-plugin-install-go]').click()
    await expect(page.locator('[data-admin-plugin-installed]')).toBeVisible({ timeout: 15_000 })
    expect(sent[0]).toContain('repo.jellyfin.org')
    await page.locator('[data-admin-plugin-installed]').getByRole('button', { name: 'Later' }).click()

    // third party: Install anyway waits for the tick
    await root.getByRole('textbox', { name: /Search/ }).fill('Invented')
    await root.locator(`[data-admin-package="${FAKE}"] [data-admin-plugin-install]`).click()
    const go = page.locator('[data-admin-plugin-install-go]')
    await expect(page.getByRole('dialog')).toContainText('not checked by the Jellyfin team')
    await expect(go).toHaveAttribute('aria-disabled', 'true')
    await page.locator('[data-admin-check="trust"]').check()
    await go.click()
    await expect.poll(() => sent.length).toBe(2)
    expect(sent[1]).toContain('plugins.invented.example')
  })

  test('a plugin page: the sealed settings frame loads, raw settings are valid JSON, versions and About', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    // the admin test server (8098) has Playback Reporting; a server without it has no settings page to show
    const installed = await adminApi.request<{ Id: string; Status: string }[]>('GET', '/Plugins')
    test.skip(!installed.some((p) => p.Id.replace(/-/g, '') === PLAYBACK_REPORTING && p.Status === 'Active'), 'Playback Reporting is not installed on this test server')
    await app.goto(`/admin/plugins/${PLAYBACK_REPORTING}`)
    const root = app.pageRoot
    await expect(root.locator('[data-admin-panel="plugin-settings"]')).toContainText('sealed frame')
    await expect(page.locator(`[data-admin-plugin-frame="${PLAYBACK_REPORTING}"]`)).toBeVisible({ timeout: 15_000 })
    await root.locator('[data-admin-raw-toggle]').click()
    await expect(root.locator('[data-admin-raw-settings]')).toContainText('Valid JSON')
    await expect(root.locator('[data-admin-panel="about"]')).toContainText('Version')
    await expect(root.locator('[data-admin-version]').first()).toBeVisible()
  })

  test('repositories: a switch waits for the Save bar (discarded); a wrong address is refused in the dialog', { tag: [TAG.admin] }, async ({ app, page }) => {
    const sent: string[] = []
    await page.route(/\/Repositories$/, async (route) => (route.request().method() === 'POST' ? (sent.push('POST'), route.fulfill({ status: 204, body: '' })) : route.fallback()))
    await app.goto('/admin/plugins/repositories')
    const root = app.pageRoot
    const row = root.locator('[data-admin-repo]').first()
    await expect(row).toContainText('Official')
    await row.getByRole('switch').click()
    await expect(root.locator('[data-admin-save-bar]')).toBeVisible()
    await root.locator('[data-admin-discard]').click()
    await expect(root.locator('[data-admin-save-bar]')).toHaveCount(0)
    await root.locator('[data-admin-action="add-repository"]').click()
    const dialog = page.locator('[data-admin-add-repo]')
    await dialog.getByRole('textbox', { name: 'Name' }).fill('Invented')
    await dialog.getByRole('textbox', { name: 'Address of its manifest' }).fill('not an address')
    await expect(dialog).toContainText('https://')
    await expect(dialog.locator('[data-admin-add-repo-go]')).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    expect(sent).toEqual([])
  })
})
