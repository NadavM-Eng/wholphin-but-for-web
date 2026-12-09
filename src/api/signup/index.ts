// Entry point of the sign-up API for the app: `signupApi` talks to the server, or to the in-memory mock when VITE_SIGNUP_MOCK=1 in development.
//
// Usage: `await signupApi.admin.list(['pending'])`, `await signupApi.submit(body)`; errors are `SignupError` with a `code`.
// The mock is loaded with a dynamic import behind `import.meta.env.DEV`, so a production build never contains it.
// In the mock, the browser console has `__wwSignupMock` (setAdmin, setMail, failNext, reset, ticketOf, snapshot, add, setSettings).
import { getAppConfig } from '../config'
import { getSession } from '../session'
import { createHttpSignupApi } from './client'
import type { SignupAdminApi, SignupApi } from './types'

export { SignupError, isSignupError } from './errors'
export type * from './types'
export { SIGNUP_STATES, SIGNUP_ERROR_CODES, MIN_FILL_MS, NOTE_MAX, USERNAME_MAX, USERNAME_MIN, isValidResetName, isValidUsername, sameName } from './types'
export { solveBotCheck } from './solveBotCheck'
export { finishWithPassword, type FinishOptions } from './finish'
// Fixtures and the mock are deliberately not re-exported: a static export would put them into production builds.
// Screens under construction import FIXTURE_TICKETS from './fixtures' directly, in development only.

/** True in a development build started with VITE_SIGNUP_MOCK=1 (for example in .env.local). */
export function signupMockEnabled(): boolean {
  return import.meta.env.DEV && import.meta.env.VITE_SIGNUP_MOCK === '1'
}

/** Our server has the sign-up and reset routes (/config.json `signup: true`), or the development mock stands in for them. */
export function signupAvailable(): boolean {
  return signupMockEnabled() || getAppConfig().signup === true
}

/**
 * What "Create an account" on the sign-in page does: 'soon' shows the "Coming soon" notice (ask whoever runs the
 * server) while this server has no sign-up routes; 'form' leads to the form, and the page then asks
 * `signupApi.info()` whether sign-ups are open (closed: no button at all, board SU-Closed).
 */
export function signupEntry(): 'soon' | 'form' {
  return signupAvailable() ? 'form' : 'soon'
}

let impl: Promise<SignupApi> | null = null

function load(): Promise<SignupApi> {
  if (!impl) {
    // the check is written out (not signupMockEnabled()) so a production build folds it to false and drops the mock's chunk
    if (import.meta.env.DEV && import.meta.env.VITE_SIGNUP_MOCK === '1') impl = import('./mock').then((m) => m.sharedMockSignupApi())
    else impl = Promise.resolve(createHttpSignupApi({ adminAuthorization: () => getSession()?.api.authorizationHeader ?? null }))
  }
  return impl
}

const admin: SignupAdminApi = {
  count: () => load().then((a) => a.admin.count()),
  list: (states) => load().then((a) => a.admin.list(states)),
  begin: (id, body) => load().then((a) => a.admin.begin(id, body)),
  progress: (id, body) => load().then((a) => a.admin.progress(id, body)),
  approve: (id, body) => load().then((a) => a.admin.approve(id, body)),
  abandon: (id) => load().then((a) => a.admin.abandon(id)),
  reject: (id, body) => load().then((a) => a.admin.reject(id, body)),
  link: (id, body) => load().then((a) => a.admin.link(id, body)),
  renew: (id, body) => load().then((a) => a.admin.renew(id, body)),
  resendMail: (id) => load().then((a) => a.admin.resendMail(id)),
  remove: (id) => load().then((a) => a.admin.remove(id)),
  getSettings: () => load().then((a) => a.admin.getSettings()),
  putSettings: (s) => load().then((a) => a.admin.putSettings(s)),
  events: (onChange, signal, onStatus) => load().then((a) => a.admin.events(onChange, signal, onStatus)),
}

/** The sign-up API the app uses; the implementation is chosen on first use. */
export const signupApi: SignupApi = {
  info: () => load().then((a) => a.info()),
  challenge: () => load().then((a) => a.challenge()),
  submit: (body) => load().then((a) => a.submit(body)),
  requestReset: (body) => load().then((a) => a.requestReset(body)),
  status: (ticket) => load().then((a) => a.status(ticket)),
  claim: (ticket) => load().then((a) => a.claim(ticket)),
  done: (ticket) => load().then((a) => a.done(ticket)),
  withdraw: (ticket) => load().then((a) => a.withdraw(ticket)),
  askNewLink: (ticket) => load().then((a) => a.askNewLink(ticket)),
  events: (ticket, onChange, signal, onStatus) => load().then((a) => a.events(ticket, onChange, signal, onStatus)),
  admin,
}
