// Screenshot scenes of the admin Playback pages (/admin/playback, /admin/playback/transcoding): the server as it is, an unsaved change, and Nvidia acceleration answered in the browser with the drop-down open and lines between rows (nothing is saved).
import type { Page } from '@playwright/test'
import type { Scene } from '../types.ts'

// TESTSRV_INSTANCE=admin npx tsx tools/shots/cli.ts --as admin --scene 'admin-playback*,admin-transcoding*' --theme PURPLE --viewport admin-1536x864 --channel msedge
// Scenes never click Save.

async function ready(page: Page) {
  await page.locator('[data-admin-field]').first().waitFor()
}

async function dirty(page: Page) {
  await ready(page)
  await page.locator('[data-admin-field="RemoteClientBitrateLimit"] input').fill('20')
  await page.locator('[data-admin-save-bar]').waitFor()
}

/** Board P-Transcoding: Nvidia NVENC with three unsaved changes, the acceleration list open, higher contrast on. */
async function nvenc(page: Page) {
  await page.route(/\/System\/Configuration\/encoding/, async (route) => {
    if (route.request().method() !== 'GET') return route.abort()
    const res = await route.fetch()
    const body = (await res.json()) as Record<string, unknown>
    await route.fulfill({
      response: res,
      json: { ...body, HardwareAccelerationType: 'nvenc', HardwareDecodingCodecs: ['h264', 'hevc'], EnableTonemapping: true, EnableThrottling: true, ThrottleDelaySeconds: 180, EnableSegmentDeletion: true, SegmentKeepSeconds: 30, TranscodingTempPath: '/cache/transcodes' },
    })
  })
  await page.reload()
  await ready(page)
  await page.locator('[data-admin-action="display"]').click()
  const lines = page.locator('[data-admin-display="row-lines"]')
  if ((await lines.getAttribute('aria-checked')) !== 'true') await lines.click()
  await page.keyboard.press('Escape')
  await page.locator('[data-admin-field="AllowAv1Encoding"] [role="switch"]').click()
  await page.locator('[data-admin-select="TonemappingAlgorithm"]').click()
  await page.locator('[data-admin-select-list] [role="option"]', { hasText: 'Reinhard' }).click()
  await page.locator('[data-admin-field="ThrottleDelaySeconds"] input').fill('120')
  await page.locator('[data-admin-select="hardware"]').click()
  await page.locator('[data-admin-select-list] [role="option"]', { hasText: 'VA-API' }).hover()
}

const scene = (name: string, path: string, prepare: (page: Page) => Promise<void>, fullPage = true): Scene => ({
  name,
  group: 'admin',
  path,
  adminOnly: true,
  servers: ['test'],
  waitFor: 'h1',
  prepare,
  fullPage,
})

export const adminPlaybackScenes: Scene[] = [
  scene('admin-playback', '/admin/playback', ready),
  scene('admin-playback-dirty', '/admin/playback', dirty),
  scene('admin-transcoding', '/admin/playback/transcoding', ready),
  scene('admin-transcoding-nvenc', '/admin/playback/transcoding', nvenc),
]
