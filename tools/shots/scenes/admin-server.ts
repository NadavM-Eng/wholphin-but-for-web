// Screenshot scenes of the admin Server page (/admin/server); API keys are always fake ones answered in the browser, so no real key reaches a picture.
import type { Page } from '@playwright/test'
import type { Scene } from '../types.ts'

// TESTSRV_INSTANCE=admin npx tsx tools/shots/cli.ts --as admin --scene 'admin-server*' --theme PURPLE --viewport wide,desktop,narrow --channel msedge
// Scenes never click Save, Restart, Shut down or Revoke.

const FAKE_KEYS = [
  { AppName: 'Backup script', AccessToken: 'a1b2000000000000000000000000f9f0e', DateCreated: '2026-11-01T10:00:00Z' },
  { AppName: 'Home automation', AccessToken: 'c3d4000000000000000000000000f1a2b', DateCreated: '2026-10-01T10:00:00Z' },
  { AppName: 'Plugin: Webhook', AccessToken: 'e5f6000000000000000000000000f7c8d', DateCreated: '2026-09-01T10:00:00Z' },
]

async function fakeKeysAndRestart(page: Page) {
  await page.route(/\/Auth\/Keys(\?|$)/, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: { Items: FAKE_KEYS, TotalRecordCount: FAKE_KEYS.length } }) : r.abort()))
  await page.route(/\/System\/Info(\?|$)/, async (route) => {
    const res = await route.fetch()
    const body = (await res.json()) as Record<string, unknown>
    await route.fulfill({ response: res, json: { ...body, HasPendingRestart: true } })
  })
  await page.reload()
  await page.locator('[data-admin-field="ServerName"]').waitFor()
  await page.locator('[data-admin-key-text]').first().waitFor()
}

/** One unsaved change (the login disclaimer), so the Save bar and its dot show; nothing is saved. */
async function dirty(page: Page) {
  await fakeKeysAndRestart(page)
  await page.locator('[data-admin-field="LoginDisclaimer"] input').fill('Private server for family and friends.')
  await page.locator('[data-admin-save-bar]').waitFor()
}

/** A server named in Hebrew (an invented name), its disks holding several libraries each. */
async function hebrewName(page: Page) {
  const NAME = '\u05e9\u05e8\u05ea \u05d4\u05d1\u05d9\u05ea'
  await page.route(/\/System\/Configuration(\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') return route.abort()
    const res = await route.fetch()
    await route.fulfill({ response: res, json: { ...((await res.json()) as object), ServerName: NAME } })
  })
  await page.route(/\/System\/Info\/Public(\?|$)/, async (route) => {
    const res = await route.fetch()
    await route.fulfill({ response: res, json: { ...((await res.json()) as object), ServerName: NAME } })
  })
  const GiB = 2 ** 30
  const folder = (Path: string, free: number, used: number, DeviceId: string) => ({ Path, FreeSpace: free * GiB, UsedSpace: used * GiB, DeviceId })
  await page.route(/\/System\/Info\/Storage/, (r) =>
    r.fulfill({
      json: {
        ProgramDataFolder: folder('/config', 180, 296, 'a'),
        CacheFolder: folder('/cache', 180, 296, 'a'),
        LogFolder: folder('/config/log', 180, 296, 'a'),
        Libraries: ['Films', 'Series', 'Kids', 'Documentaries', '\u05e1\u05e8\u05d8\u05d9\u05dd'].map((Name, i) => ({ Id: `b${i}`, Name, Folders: [folder(`/media/${i}`, 610, 3110, 'b')] })),
      },
    }),
  )
  await page.route(/\/Auth\/Keys(\?|$)/, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: { Items: FAKE_KEYS, TotalRecordCount: FAKE_KEYS.length } }) : r.abort()))
  await page.route(/\/System\/Info(\?|$)/, async (route) => {
    const res = await route.fetch()
    const body = (await res.json()) as Record<string, unknown>
    await route.fulfill({ response: res, json: { ...body, ServerName: NAME } })
  })
  await page.reload()
  await page.locator('[data-admin-field="ServerName"]').waitFor()
  await page.locator('[data-admin-disk]').first().waitFor()
}

const scene = (name: string, prepare: (page: Page) => Promise<void>, fullPage = true): Scene => ({
  name,
  group: 'admin',
  path: '/admin/server',
  adminOnly: true,
  servers: ['test'],
  waitFor: 'h1',
  prepare,
  fullPage,
})

export const adminServerScenes: Scene[] = [scene('admin-server', fakeKeysAndRestart), scene('admin-server-dirty', dirty), scene('admin-server-hebrew', hebrewName)]
