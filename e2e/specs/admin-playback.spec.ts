// Admin Playback against the test server: the pages and the transcoding summary, a real save of the streaming limit and a trickplay width (restored afterwards), a real save of an encoding switch (restored), settings that follow the acceleration kind, and the question before saving a new acceleration (cancelled, nothing sent).
import { TAG, expect, test } from '../fixtures'

interface Config {
  RemoteClientBitrateLimit?: number
  TrickplayOptions?: { WidthResolutions?: number[] }
}
interface Encoding {
  AllowAv1Encoding?: boolean
  HardwareAccelerationType?: string
}

test.describe('Playback', () => {
  test('streaming limit and trickplay widths: saved together, then restored', { tag: [TAG.admin] }, async ({ app, adminApi }) => {
    await adminApi.snapshotConfig('system')
    await app.goto('/admin/playback')
    const root = app.pageRoot
    await expect(root.getByRole('heading', { level: 1, name: 'Playback' })).toBeVisible()
    await expect(root.locator('[data-admin-transcoding-summary]')).toBeVisible()
    await root.locator('[data-admin-field="RemoteClientBitrateLimit"] input').fill('12.5')
    await root.locator('[data-admin-field="WidthResolutions"] input').fill('320, 480')
    const bar = root.locator('[data-admin-save-bar]')
    await expect(bar).toContainText('2 changes are not saved yet')
    await bar.locator('[data-admin-save]').click()
    await expect(bar).toHaveCount(0)
    const cfg = await adminApi.request<Config>('GET', '/System/Configuration')
    expect(cfg.RemoteClientBitrateLimit).toBe(12_500_000)
    expect(cfg.TrickplayOptions?.WidthResolutions).toEqual([320, 480])
  })

  test('a minimum above the maximum cannot be saved', { tag: [TAG.admin] }, async ({ app }) => {
    await app.goto('/admin/playback')
    const root = app.pageRoot
    await root.locator('[data-admin-field="MinResumePct"] input').fill('95')
    // the reason at the field, and the Save bar counts what needs fixing (board S-Devices-Playback)
    await expect(root.locator('[data-admin-field="MinResumePct"] [data-admin-field-error]')).toContainText('Must be below the maximum')
    await expect(root.locator('[data-admin-save-bar]')).toContainText('1 field needs fixing')
    await expect(root.locator('[data-admin-save]')).toHaveAttribute('aria-disabled', 'true')
    // a width that is not a number is a second one
    await root.locator('[data-admin-field="WidthResolutions"] input').fill('320, 480, abc')
    await expect(root.locator('[data-admin-field="WidthResolutions"] [data-admin-field-error]')).toContainText('Whole numbers in pixels')
    await expect(root.locator('[data-admin-save-bar]')).toContainText('2 fields need fixing')
    await root.locator('[data-admin-discard]').click()
  })
})

test.describe('Transcoding', () => {
  test('an encoding switch is saved for real, then restored; the settings follow the acceleration kind', { tag: [TAG.admin] }, async ({ app, adminApi }) => {
    const before = (await adminApi.snapshotConfig('encoding')) as Encoding
    await app.goto('/admin/playback')
    await app.pageRoot.locator('[data-admin-transcoding-summary]').click()
    const root = app.pageRoot
    await expect(root.getByRole('heading', { level: 1, name: 'Transcoding' })).toBeVisible()
    await root.locator('[data-admin-field="AllowAv1Encoding"] [role="switch"]').click()
    await root.locator('[data-admin-save]').click()
    await expect(root.locator('[data-admin-save-bar]')).toHaveCount(0)
    expect((await adminApi.request<Encoding>('GET', '/System/Configuration/encoding')).AllowAv1Encoding).toBe(!before.AllowAv1Encoding)

    // Nvidia shows its own decoder settings; without acceleration they are gone
    await root.getByRole('combobox', { name: 'Hardware acceleration' }).click()
    await app.page.getByRole('listbox').getByRole('option', { name: 'Nvidia NVENC' }).click()
    await expect(root.locator('[data-admin-field="EnableEnhancedNvdecDecoder"]')).toBeVisible()
    await expect(root.locator('[data-admin-field="HardwareDecodingCodecs"]')).toContainText('VC1')
    await expect(root.locator('[data-admin-field="VaapiDevice"]')).toHaveCount(0)
  })

  test('a new acceleration asks before it is saved; Cancel sends nothing', { tag: [TAG.admin] }, async ({ app, page }) => {
    const posts: string[] = []
    await page.route(/\/System\/Configuration\/encoding/, (route) => {
      if (route.request().method() === 'POST') posts.push(route.request().url())
      return route.request().method() === 'POST' ? route.fulfill({ status: 204, body: '' }) : route.fallback()
    })
    await app.goto('/admin/playback/transcoding')
    const root = app.pageRoot
    await root.getByRole('combobox', { name: 'Hardware acceleration' }).click()
    await page.getByRole('listbox').getByRole('option', { name: 'VA-API' }).click()
    await expect(root.locator('[data-admin-field="VaapiDevice"]')).toBeVisible()
    await root.locator('[data-admin-save]').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Change hardware acceleration?')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    expect(posts).toEqual([])
    await expect(root.locator('[data-admin-save-bar]')).toBeVisible()
  })
})
