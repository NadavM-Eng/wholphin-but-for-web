// Entry point of Seerr access for the app and the admin panel: `seerrAccessApi` talks to our server, or to the in-memory mock when VITE_SIGNUP_MOCK=1 in development.
//
// Usage: `await seerrAccessApi.viewer.mine()`, `await seerrAccessApi.admin.list(['waiting'])`; errors are SeerrAccessError.
// The mock is loaded with a dynamic import behind `import.meta.env.DEV`, so a production build never contains it.
// In the mock, the browser console has `__wwSeerrAccessMock` (addAsk, setConnection, setViewer, setAdmin, markGone, failNext, reset, snapshot).
import { getAppConfig } from '../config'
import { getSession } from '../session'
import { createHttpSeerrAccessApi, type SeerrAccessApi } from './client'
import type { SeerrAccessAdminApi, SeerrAccessViewerApi } from './types'

export { SeerrAccessError, isSeerrAccessError, SEERR_ACCESS_ERROR_STATUS } from './errors'
export type { SeerrAccessClientErrorCode } from './errors'
export type * from './types'
export { ACCESS_NOTE_MAX, ACCESS_REASONS, ACCESS_STATES, ASK_AGAIN_DAYS, SEERR_ACCESS_ERRORS, SEERR_CONNECTION_STATES } from './types'
export type { SeerrAccessApi } from './client'

/** True in a development build started with VITE_SIGNUP_MOCK=1 (the same switch as the sign-up mock). */
export function seerrAccessMockEnabled(): boolean {
  return import.meta.env.DEV && import.meta.env.VITE_SIGNUP_MOCK === '1'
}

/** Our server acts for viewers in Seerr (/config.json `seerrServer: true`), or the development mock stands in for it. */
export function seerrServerMode(): boolean {
  return seerrAccessMockEnabled() || getAppConfig().seerrServer === true
}

let impl: Promise<SeerrAccessApi> | null = null

function load(): Promise<SeerrAccessApi> {
  if (!impl) {
    // the check is written out (not seerrAccessMockEnabled()) so a production build folds it to false and drops the mock's chunk
    if (import.meta.env.DEV && import.meta.env.VITE_SIGNUP_MOCK === '1') impl = import('./mock').then((m) => m.sharedMockSeerrAccessApi())
    else impl = Promise.resolve(createHttpSeerrAccessApi({ authorization: () => getSession()?.api.authorizationHeader ?? null }))
  }
  return impl
}

const viewer: SeerrAccessViewerApi = {
  mine: () => load().then((a) => a.viewer.mine()),
  ask: (note) => load().then((a) => a.viewer.ask(note)),
  cancel: () => load().then((a) => a.viewer.cancel()),
}

const admin: SeerrAccessAdminApi = {
  getConnection: (check) => load().then((a) => a.admin.getConnection(check)),
  testKey: (k) => load().then((a) => a.admin.testKey(k)),
  saveKey: (k) => load().then((a) => a.admin.saveKey(k)),
  removeKey: () => load().then((a) => a.admin.removeKey()),
  count: () => load().then((a) => a.admin.count()),
  list: (states) => load().then((a) => a.admin.list(states)),
  approve: (id) => load().then((a) => a.admin.approve(id)),
  decline: (id, o) => load().then((a) => a.admin.decline(id, o)),
  remove: (id) => load().then((a) => a.admin.remove(id)),
  grant: (id) => load().then((a) => a.admin.grant(id)),
  events: (onChange, signal, onStatus) => load().then((a) => a.admin.events(onChange, signal, onStatus)),
}

/** Seerr access as the app and the admin panel use it; the implementation is chosen on first use. */
export const seerrAccessApi: SeerrAccessApi = { viewer, admin }
