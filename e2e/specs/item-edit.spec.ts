// The administrator's item editor (/item/:id/edit) on one dummy film (a 1 KB clip made for it under the throwaway server's Movies library): the menu entry, saving metadata, refresh, identify, image upload and delete, and finally Delete with files (typed confirmation). Skipped when the dummy film is not there; never touches other titles.
import { existsSync } from 'node:fs'
import path from 'node:path'
import { TAG, expect, test } from '../fixtures'
import type { AdminApi } from '../fixtures/adminApi'
import { REPO_ROOT } from '../fixtures/env'

const DUMMY = 'ZZ Dummy Edit Test'
const DUMMY_DIR = path.join(REPO_ROOT, 'dev', 'testserver', 'data', 'media', 'Movies', 'ZZ Dummy Edit Test (2099)')
// a 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

async function dummyId(adminApi: AdminApi): Promise<string | null> {
  const r = await adminApi.request<{ Items: { Id: string }[] }>('GET', `/Users/${adminApi.userId}/Items`, {
    query: { Recursive: true, SearchTerm: DUMMY, IncludeItemTypes: 'Movie' },
  })
  return r.Items[0]?.Id ?? null
}

test.describe.serial('item editor', () => {
  test('the More menu has Edit, and the editor saves a tag', { tag: [TAG.admin] }, async ({ page, app, adminApi }) => {
    const id = await dummyId(adminApi)
    test.skip(!id, 'needs the dummy film (see the header of this file)')
    await app.goto(`/item/${id}`)
    await page.getByRole('button', { name: 'More' }).first().click()
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
    await expect(page).toHaveURL((u) => u.pathname === `/item/${id}/edit`)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(DUMMY)
    const tag = `e2e-tag-${Date.now()}`
    const tags = page.getByRole('group', { name: 'Tags' })
    await tags.getByRole('textbox').fill(tag)
    await tags.getByRole('button', { name: 'Add' }).click()
    await expect(page.getByText('Unsaved changes')).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('details.png'), fullPage: true })
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('No changes')).toBeVisible()
    const saved = await adminApi.request<{ Tags: string[]; Path: string }>('GET', `/Users/${adminApi.userId}/Items/${id}`)
    expect(saved.Tags).toContain(tag)
    expect(saved.Path).toContain('ZZ Dummy Edit Test')
    // and the chip's Remove takes it out again
    await tags.getByRole('button', { name: `Remove ${tag}` }).click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('No changes')).toBeVisible()
    const after = await adminApi.request<{ Tags: string[] }>('GET', `/Users/${adminApi.userId}/Items/${id}`)
    expect(after.Tags).not.toContain(tag)
  })

  test('refresh asks before replacing everything; identify searches', { tag: [TAG.admin] }, async ({ page, app, adminApi }) => {
    const id = await dummyId(adminApi)
    test.skip(!id, 'needs the dummy film')
    await app.goto(`/item/${id}/edit?tab=manage`)
    await page.getByLabel('Mode').selectOption('replaceAll')
    await page.getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(page.getByRole('dialog')).toContainText('overwrites what is there')
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.getByLabel('Mode').selectOption('scan')
    await page.getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect(page.getByText('Refresh started')).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('manage.png'), fullPage: true })

    await app.goto(`/item/${id}/edit?tab=identify`)
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    // the throwaway server may be offline: either a result list or a "no matches" / failure note
    await expect(page.getByText(/Results|The search failed/)).toBeVisible({ timeout: 30_000 })
    await page.screenshot({ path: test.info().outputPath('identify.png'), fullPage: true })
  })

  test('upload a poster, then delete it with a confirmation', { tag: [TAG.admin] }, async ({ page, app, adminApi }) => {
    const id = await dummyId(adminApi)
    test.skip(!id, 'needs the dummy film')
    await app.goto(`/item/${id}/edit?tab=images`)
    const poster = page.locator('section', { has: page.getByRole('heading', { name: 'Poster' }) })
    await expect(poster).toBeVisible()
    const chooser = page.waitForEvent('filechooser')
    await poster.getByRole('button', { name: 'Upload' }).click()
    await (await chooser).setFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG })
    await expect(page.getByText('Image uploaded')).toBeVisible()
    await expect(poster.locator('img')).toHaveCount(1)
    await page.screenshot({ path: test.info().outputPath('images.png'), fullPage: true })
    await poster.getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByText('Image deleted')).toBeVisible()
    await expect(poster.locator('img')).toHaveCount(0)
  })

  test('Delete with files needs the typed word, then removes the title and its file', { tag: [TAG.admin] }, async ({ page, app, adminApi }) => {
    const id = await dummyId(adminApi)
    test.skip(!id, 'needs the dummy film')
    expect(existsSync(DUMMY_DIR), 'only the dummy film is ever deleted').toBe(true)
    await app.goto(`/item/${id}/edit?tab=manage`)
    await page.getByRole('button', { name: 'Delete with files…' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('files on the disk will be deleted')
    const confirm = dialog.getByRole('button', { name: 'Delete forever' })
    await expect(confirm).toHaveAttribute('aria-disabled', 'true')
    await dialog.getByRole('textbox').fill('delete')
    await page.screenshot({ path: test.info().outputPath('delete.png') })
    await expect(confirm).not.toHaveAttribute('aria-disabled', 'true')
    await confirm.click()
    await expect(page).toHaveURL((u) => u.pathname === '/')
    await expect.poll(() => dummyId(adminApi), { timeout: 15_000 }).toBeNull()
    await expect.poll(() => existsSync(path.join(DUMMY_DIR, 'ZZ Dummy Edit Test (2099).mkv'))).toBe(false)
  })
})
