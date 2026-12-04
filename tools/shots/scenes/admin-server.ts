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

export const adminServerScenes: Scene[] = [scene('admin-server', fakeKeysAndRestart), scene('admin-server-dirty', dirty)]
