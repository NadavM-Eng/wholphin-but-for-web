// Reusable steps of the sign-in screens (server list, user list, login dialog). Specs compose them; each step
// asserts the screen it ends on, so a failing step names the screen that broke.
import type { Page } from '@playwright/test'
import { expect } from '../fixtures'
import type { App } from '../fixtures/app'
import { testServerEnv } from '../fixtures/env'

export const serverList = (page: Page) => page.getByRole('heading', { name: 'Select Server' })
export const userList = (page: Page) => page.getByRole('heading', { name: "Who's watching?" })
export const addServerDialog = (page: Page) => page.getByRole('dialog', { name: 'Add Server' })
/** The Quick Connect dialog: the code to type and the QR ("Use name and password" opens the page's password panel). */
export const loginDialog = (page: Page) => page.getByRole('dialog', { name: 'Quick Connect' })
/** The password panel that opens under a circle, or under "Another account" with a name field. */
export const passwordPanel = (page: Page) => page.locator('[data-password-panel]')

/** A user circle on the user list (role=button named after the user). */
export const userCircle = (page: Page, name: string) => page.locator('[data-card-surface]').and(page.getByRole('button', { name, exact: true }))

/** Opens Add Server, submits `url` and waits for the user list. */
export async function addServer(app: App, url = testServerEnv().url) {
  const { page } = app
  await expect(serverList(page)).toBeVisible()
  await app.activate(page.getByRole('button', { name: 'Add Server' }))
  const dialog = addServerDialog(page)
  await dialog.getByRole('textbox', { name: 'Enter Server IP or URL' }).fill(url)
  await app.activate(dialog.getByRole('button', { name: 'Submit' }))
  await expect(userList(page)).toBeVisible({ timeout: 20_000 })
}

/** From the user list: "Another account", which opens the name and password panel under it. */
export async function openPasswordLogin(app: App) {
  const { page } = app
  await app.activate(page.getByRole('button', { name: 'Another account', exact: true }))
  const panel = passwordPanel(page)
  await expect(panel.getByRole('textbox', { name: 'Username' })).toBeVisible()
  return panel
}

/** Fills the "Another account" panel and signs in. */
export async function submitPassword(app: App, username: string, password: string) {
  const panel = passwordPanel(app.page)
  await panel.getByRole('textbox', { name: 'Username' }).fill(username)
  await panel.getByLabel('Password', { exact: true }).fill(password)
  await app.activate(panel.getByRole('button', { name: 'Sign in', exact: true }))
}

/** Full sign-in through the UI from a signed-out start: add the test server, add the user, log in. */
export async function signInThroughUi(app: App, which: 'user' | 'user2' = 'user') {
  const env = testServerEnv()
  await addServer(app)
  await openPasswordLogin(app)
  await submitPassword(app, which === 'user' ? env.user : env.user2, which === 'user' ? env.password : env.password2)
}

/** The drawer's profile entry (user name + server name); activating it switches user. */
export const profileEntry = (page: Page) => page.locator('[data-shell-drawer] [data-drawer-id="profile"]')
