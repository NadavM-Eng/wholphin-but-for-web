// Screenshot scenes of the admin Users pages (/admin/users, a user, Add user); the widths, phone and RTL variants come from the run's flags.
import type { Page } from '@playwright/test'
import type { Scene } from '../types.ts'

// TESTSRV_INSTANCE=admin npx tsx tools/shots/cli.ts --as admin --scene 'admin-user*' --theme PURPLE --viewport wide,desktop,narrow --channel msedge
// Scenes never click Save, Delete or a password button; the busy scene mocks its reads in the browser.

const NAMES = ['Alex', 'Avery', 'Blake', 'Casey', 'Drew', 'Emery', 'Finley', 'Gray', 'Harper', 'Indy', 'Jules', 'Kai', 'Lane', 'Morgan', 'Noor', 'Oakley', 'Parker', 'Quinn', 'Reese', 'Sage']
const hex = (n: number) => n.toString(16).padStart(31, '0')

/** 412 accounts, 38 of them playing now, four administrators, nine disabled. */
async function busyUsers(page: Page) {
  const now = await page.evaluate(() => Date.now())
  const users = Array.from({ length: 412 }, (_, i) => ({
    Id: `e${hex(i)}`,
    Name: i < NAMES.length ? NAMES[i] : `${NAMES[i % NAMES.length]} ${Math.floor(i / NAMES.length)}`,
    HasPassword: true,
    LastActivityDate: new Date(now - i * 60_000).toISOString(),
    Policy: {
      IsAdministrator: i === 0 || i === 6 || i === 200 || i === 300,
      IsDisabled: i % 45 === 44,
      IsHidden: false,
      EnableAllFolders: i % 3 !== 1,
      EnabledFolders: i % 3 === 1 ? ['a', 'b', 'c', 'd', 'e'].slice(0, 3 + (i % 5)) : [],
      MaxParentalRating: i === 10 ? 13 : null,
      AuthenticationProviderId: 'x',
      PasswordResetProviderId: 'y',
    },
  }))
  await page.routeWebSocket(/\/socket/, (ws) => ws.close())
  await page.route(/\/Users(\?|$)/, (r) => r.fulfill({ json: users }))
  await page.route(/\/Sessions(\?|$)/, (r) => r.fulfill({ json: users.slice(0, 38).map((u, i) => ({ Id: `s${i}`, UserId: u.Id, UserName: u.Name, IsActive: true, Client: 'Wholphin', DeviceName: 'TV', DeviceId: `d${i}` })) }))
  await page.reload()
  await page.locator('[data-admin-user]').first().waitFor()
}

/** The first account's page (the list is sorted by last seen). */
async function openUser(page: Page) {
  await page.locator('[data-admin-user] a[aria-label]').first().click()
  await page.locator('[data-admin-page="user"] h1').waitFor()
  await page.locator('[data-admin-field="EnableMediaPlayback"]').waitFor()
}

/** The test server's ordinary account, which has plays: its "Recently watched" list. */
async function openWatcher(page: Page) {
  await page.locator('[data-admin-user]').first().waitFor()
  await page.locator('[data-admin-user]', { has: page.locator('[data-admin-watched-item]') }).first().locator('a[aria-label]').click()
  await page.locator('[data-admin-recent]').waitFor()
}

/** A user's page with three unsaved changes, so the Save bar and the gold dots show (nothing is saved). */
async function dirtyUser(page: Page) {
  await openUser(page)
  await page.locator('[data-admin-field="EnableLiveTvAccess"] [role="switch"]').first().click()
  await page.locator('[data-admin-field="RemoteClientBitrateLimit"] input').fill('20')
  await page.locator('[data-admin-field="IsHidden"] [role="switch"]').first().click()
  await page.locator('[data-admin-save-bar]').waitFor()
}

async function openAdd(page: Page) {
  await page.locator('[data-admin-action="add-user"]').click()
  await page.locator('[data-admin-add-user]').waitFor()
}

const scene = (name: string, path: string, prepare?: (page: Page) => Promise<void>, fullPage = true): Scene => ({
  name,
  group: 'admin',
  path,
  adminOnly: true,
  servers: ['test'],
  waitFor: 'h1',
  ...(prepare ? { prepare } : {}),
  fullPage,
})

export const adminUsersScenes: Scene[] = [
  scene('admin-users', '/admin/users', (p) => p.locator('[data-admin-user]').first().waitFor()),
  scene('admin-users-busy', '/admin/users', busyUsers),
  scene('admin-users-add', '/admin/users', openAdd, false),
  scene('admin-user', '/admin/users', openUser),
  scene('admin-user-dirty', '/admin/users', dirtyUser),
  scene('admin-user-recent', '/admin/users', openWatcher),
]
