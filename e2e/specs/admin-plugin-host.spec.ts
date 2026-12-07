// The sandboxed plugin settings host against the test server: five plugins' own settings pages load in the frame, show their current settings and save a change the server keeps (each change put back afterwards), and a hostile page in the same frame reaches none of the app's storage, cookies, sign-in or network.
import type { FrameLocator, Page } from '@playwright/test'
import { PLUGIN_HOST_CSP } from '../../server/security'
import { TAG, expect, test } from '../fixtures'

/** The host page and its files with the header policy the production server sends, not only the page's own meta policy (security review LOW-6). */
async function withRealHostPolicy(page: Page) {
  await page.route(/\/admin-plugin-host\//, async (route) => {
    const res = await route.fetch()
    await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': PLUGIN_HOST_CSP } })
  })
}
import type { AdminApi } from '../fixtures/adminApi'

type Config = Record<string, unknown>

interface Case {
  name: string
  id: string
  page: string
  /** Named configuration the plugin keeps its settings in, instead of its own. */
  named?: string
  field: string
  /** The value the page should show for the stored settings. */
  shown: (c: Config) => string
  /** A new value for the field, different from the stored one. */
  next: (c: Config) => string
  /** The stored value after saving. */
  stored: (c: Config) => unknown
  /** How the page saves: its submit button, or right away when the field changes. */
  save: (f: FrameLocator) => Promise<void>
  /** More the page shows once loaded (data it asked the bridge for beyond its settings). */
  shows?: (f: FrameLocator) => Promise<void>
}

const submit = (f: FrameLocator) => f.locator('button[type="submit"]').first().click()

const CASES: Case[] = [
  {
    name: 'Chapter Segments Provider',
    id: '698b6f3314ca49b59d79fc3c0ab941f5',
    page: 'Chapter Segments Provider',
    field: '#CustomMappingIntro',
    shown: (c) => String(c.CustomMappingIntro ?? ''),
    next: (c) => (c.CustomMappingIntro === 'Invented intro' ? 'Invented opening' : 'Invented intro'),
    stored: (c) => c.CustomMappingIntro,
    save: submit,
  },
  {
    name: 'Playback Reporting',
    id: '5c53438191a343cb907a35aa02eb9d2c',
    page: 'playback_report_settings',
    named: 'playback_reporting',
    field: '#max_data_age_select',
    shown: (c) => String(c.MaxDataAge),
    next: (c) => (c.MaxDataAge === 24 ? '36' : '24'),
    stored: (c) => String(c.MaxDataAge),
    // the people list comes from the bridge, and the plugin's tab bar from LibraryMenu
    shows: async (f) => {
      await expect.poll(() => f.locator('#user_list_for_add option').count()).toBeGreaterThan(0)
      await expect(f.locator('#tabs button[aria-current="page"]')).toHaveText('Settings')
    },
    // this page saves as soon as the choice changes
    save: async () => {},
  },
  {
    name: 'TMDb',
    id: 'b8715ed16c4745289ad3f72deb539cd4',
    page: 'TMDb',
    field: '#maxCastMembers',
    shown: (c) => String(c.MaxCastMembers),
    next: (c) => String(Number(c.MaxCastMembers) + 1),
    stored: (c) => String(c.MaxCastMembers),
    save: submit,
    // the image sizes come from the plugin's own API path, through the bridge
    shows: async (f) => expect.poll(() => f.locator('#selectPosterSize option').count()).toBeGreaterThan(1),
  },
  {
    name: 'Fanart',
    id: '170a157fac6c437aabddca9c25cebd39',
    page: 'fanart',
    field: '#apikey',
    shown: (c) => String(c.PersonalApiKey ?? ''),
    next: () => 'invented-key-0000',
    stored: (c) => c.PersonalApiKey,
    save: submit,
  },
  {
    name: 'Webhook',
    id: '71552a5a5c5c4350a2aeebe451a30173',
    page: 'Webhook',
    field: '#txtServerUrl',
    shown: (c) => String(c.ServerUrl ?? ''),
    next: () => 'https://media.invented.example',
    stored: (c) => c.ServerUrl,
    save: (f) => f.locator('#saveConfig').click(),
  },
]

const configPath = (c: Case) => (c.named ? `/System/Configuration/${c.named}` : `/Plugins/${c.id}/Configuration`)
const readConfig = (api: AdminApi, c: Case) => api.request<Config>('GET', configPath(c))

test.describe('Plugin settings host', () => {
  for (const c of CASES) {
    test(`${c.name}: its page loads in the sandbox, shows the stored settings and saves a change`, { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
      const installed = await adminApi.request<{ Id: string; Status: string }[]>('GET', '/Plugins')
      test.skip(!installed.some((p) => p.Id === c.id && p.Status === 'Active'), `${c.name} is not installed on the test server`)
      const before = await readConfig(adminApi, c)
      adminApi.track(`${c.name} settings`, async () => void (await adminApi.request('POST', configPath(c), { body: before })))

      await app.goto(`/dev/plugin-host?plugin=${c.id}&page=${encodeURIComponent(c.page)}`)
      await expect(page.locator('[data-plugin-host-status]')).toHaveAttribute('data-plugin-host-status', 'loaded')
      const frame = page.frameLocator('[data-admin-plugin-frame]')
      const field = frame.locator(c.field)
      await expect(field).toHaveValue(c.shown(before))
      await c.shows?.(frame)
      await page.screenshot({ path: test.info().outputPath('frame.png'), fullPage: true })

      const value = c.next(before)
      if ((await field.evaluate((el) => el.tagName)) === 'SELECT') await field.selectOption(value)
      else await field.fill(value)
      await c.save(frame)
      await expect.poll(async () => c.stored(await readConfig(adminApi, c)), { timeout: 10_000 }).toBe(value)

      // put it back now (teardown does it again if this fails)
      await adminApi.request('POST', configPath(c), { body: before })
      expect(c.stored(await readConfig(adminApi, c))).toEqual(c.stored(before))
    })
  }

  test('a hostile page in the frame reaches none of the app’s storage, cookies, sign-in, network or other settings (under the real host policy)', { tag: [TAG.admin] }, async ({ app, page, guard }) => {
    guard.allow(/violates the following Content Security Policy directive: "connect-src 'none'"|Refused to connect because it violates the document's Content Security Policy/, 'the hostile page provokes the network block')
    guard.allow(/in a sandboxed frame whose 'allow-popups' permission is not set/, 'the hostile page provokes the popup block')
    await withRealHostPolicy(page)
    // Playback Reporting: a plugin with API extras, so the control-character paths start inside an allowed prefix
    await app.goto('/dev/plugin-host?plugin=5c53438191a343cb907a35aa02eb9d2c&name=Playback%20Reporting&test=hostile')
    // the app does keep a sign-in in this browser: the frame must not see it
    expect(await page.evaluate(() => localStorage.length)).toBeGreaterThan(0)
    const pre = page.locator('[data-hostile-report]')
    await expect(pre).toBeVisible({ timeout: 15_000 })
    const report = JSON.parse((await pre.textContent()) ?? '{}') as Record<string, string>
    await test.info().attach('hostile-report', { body: JSON.stringify(report, null, 2), contentType: 'application/json' })
    expect(Object.keys(report).length).toBeGreaterThanOrEqual(17)
    const reached = Object.entries(report).filter(([, v]) => !v.startsWith('blocked'))
    expect(reached, JSON.stringify(report, null, 2)).toEqual([])
    // calls outside the plugin's allowance, and paths with control characters or encoded dots, are refused by the bridge
    for (const k of ['bridgeOtherSettings', 'bridgeOtherPlugin', 'bridgeApi', 'bridgeTab', 'bridgeNewline', 'bridgeEncoded']) expect(report[k], k).toBe('blocked: HTTP 403')
    // forged ui messages without the session token opened nothing (security review MEDIUM-2/3)
    await expect(page.locator('[data-admin-plugin-link], [data-admin-plugin-confirm]')).toHaveCount(0)
    // the frame is sandboxed without same-origin, popups or top navigation, inside a border that names the plugin
    await expect(page.locator('[data-admin-plugin-frame]')).toHaveAttribute('sandbox', 'allow-scripts allow-forms')
    await expect(page.locator('[data-admin-plugin-frame-box]')).toContainText('Content from Playback Reporting')
  })

  test('a plugin page that navigates its frame away is dropped: the frame goes and nothing answers it (security review MEDIUM-2)', { tag: [TAG.admin] }, async ({ app, page }) => {
    await withRealHostPolicy(page)
    await app.goto('/dev/plugin-host?plugin=5c53438191a343cb907a35aa02eb9d2c&test=navigate')
    await expect(page.locator('[data-plugin-host-status]')).toHaveAttribute('data-plugin-host-status', 'failed', { timeout: 15_000 })
    await expect(page.locator('[data-admin-plugin-frame]')).toHaveCount(0)
  })

  test('the host page is served with its own policy: sandboxed, framed by the app only, no network', { tag: [TAG.admin] }, async ({ page }) => {
    // the policy the production server sends (server/security.ts); its own tests check the server sends it
    expect(PLUGIN_HOST_CSP).toContain('sandbox allow-scripts allow-forms')
    expect(PLUGIN_HOST_CSP).toContain("frame-ancestors 'self'")
    expect(PLUGIN_HOST_CSP).toContain("connect-src 'none'")
    // opened in a tab of its own under that policy, the host is still sandboxed: no storage
    await withRealHostPolicy(page)
    await page.goto('/admin-plugin-host/index.html')
    expect(await page.evaluate(() => origin)).toBe('null')
  })
})
