// Every admin page scrolled down by 600px (window view, not full page): what stays in view over the panels while scrolling (the app's clock stays fixed on purpose); compare-only, run on request.
import type { Page } from '@playwright/test'
import type { Scene } from '../types.ts'

// TESTSRV_INSTANCE=admin npx tsx tools/shots/cli.ts --as admin --scene 'admin-scrolled*' --theme PURPLE --viewport desktop-1920x1080,qhd-2560x1440 --channel msedge

const scrolled = (ready: string, open?: string) => async (page: Page) => {
  if (open) {
    await page.locator(open).first().waitFor()
    await page.locator(open).first().click()
  }
  await page.locator(ready).first().waitFor()
  await page.evaluate('window.scrollTo(0, 600)')
  await page.waitForTimeout(200)
}

const scene = (name: string, path: string, prepare: (page: Page) => Promise<void>): Scene => ({
  name: `admin-scrolled-${name}`,
  group: 'admin',
  path,
  adminOnly: true,
  servers: ['test'],
  waitFor: 'h1',
  prepare,
  compareOnly: true,
})

export const adminScrolledScenes: Scene[] = [
  scene('overview', '/admin', scrolled('[data-admin-panel="volumes"]')),
  scene('users', '/admin/users', scrolled('[data-admin-user]')),
  scene('user', '/admin/users', scrolled('[data-admin-field="EnableMediaPlayback"]', '[data-admin-user] a[aria-label]')),
  scene('server', '/admin/server', scrolled('[data-admin-panel="general"]')),
  scene('libraries', '/admin/libraries', scrolled('[data-admin-library]')),
  scene('library', '/admin/libraries', scrolled('[data-admin-provider]', '[data-admin-library]')),
  scene('defaults', '/admin/libraries/defaults', scrolled('[data-admin-field]')),
  scene('activity', '/admin/activity', scrolled('[data-admin-log-row]')),
  scene('devices', '/admin/devices', scrolled('[data-admin-device]')),
  scene('device', '/admin/devices', scrolled('[data-admin-page="device"] h1', '[data-admin-device] a[aria-label]')),
  scene('playback', '/admin/playback', scrolled('[data-admin-field]')),
  scene('transcoding', '/admin/playback/transcoding', scrolled('[data-admin-field]')),
]
