// Jellyfin client wiring and the server/user session lifecycle. Port of W/data/ServerRepository.kt,
// W/data/MostRecentServer.kt and the setup view models (spec 06 §5).
import { Jellyfin, RecommendedServerInfoScore, type Api, type RecommendedServerInfo } from '@jellyfin/sdk'
import {
  ProductNameIssue,
  SlowResponseIssue,
  SystemInfoIssue,
  VersionMissingIssue,
  VersionOutdatedIssue,
  VersionUnsupportedIssue,
  type RecommendedServerIssue,
} from '@jellyfin/sdk/lib/models/recommended-server-issue'
import type { AuthenticationResult, PublicSystemInfo, UserDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api'
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import { isUuid, normalizeId } from '../lib/ids'
import { readString, writeString } from '../lib/storage'
import {
  getServer,
  getUser,
  isProtected,
  patchUser,
  storedForm,
  upsertServer,
  upsertUser,
  userKey,
  useSessionStore,
  type CurrentSession,
  type SavedServer,
  type SavedUser,
} from '../stores/session'
import { getAppConfig, loadAppConfig } from './config'
import { queryClient } from './queryClient'
import { loadSnapshot, restoreSnapshot } from './sessionSnapshot'

export type { CurrentSession, SavedServer, SavedUser } from '../stores/session'

/** Timeout for reachability probes and setup calls (upstream: 6 s request/connect/socket). */
export const PROBE_TIMEOUT_MS = 6000
/**
 * How long the sign-in and reset pages wait for the people list and the server's public state. Web: a Jellyfin busy
 * with a library scan answered `/Users/Public` after 4 to 20 s; Jellyfin's own page simply waits.
 */
export const BUSY_SERVER_TIMEOUT_MS = 30_000
/** Quick Connect state polling interval (SwitchUserViewModel). */
export const QUICK_CONNECT_POLL_MS = 5000

// ---------------------------------------------------------------------------------------------
// Client identity (spec 06 §5.9)

const DEVICE_ID_KEY = 'wholphin.deviceId'

function randomId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID().replace(/-/g, '')
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
}

/** Stable random id per browser profile. */
export function getDeviceId(): string {
  let id = readString(DEVICE_ID_KEY)
  if (!id) {
    id = randomId()
    writeString(DEVICE_ID_KEY, id)
  }
  return id
}

/** "Chrome on Windows" style name from a user agent string. */
export function deviceNameFromUserAgent(ua: string): string {
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /SamsungBrowser\//.test(ua)
          ? 'Samsung Internet'
          : /Chrome\/|CriOS\//.test(ua)
            ? 'Chrome'
            : /Safari\//.test(ua)
              ? 'Safari'
              : 'Browser'
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPod/.test(ua)
        ? 'iOS'
        : /iPad/.test(ua)
          ? 'iPadOS'
          : /CrOS/.test(ua)
            ? 'ChromeOS'
            : /Mac OS X|Macintosh/.test(ua)
              ? 'macOS'
              : /Linux/.test(ua)
                ? 'Linux'
                : null
  return os ? `${browser} on ${os}` : browser
}

export const CLIENT_NAME = 'Wholphin Web'
export const CLIENT_VERSION = __APP_VERSION__

export const jellyfin = new Jellyfin({
  clientInfo: { name: CLIENT_NAME, version: CLIENT_VERSION },
  deviceInfo: {
    id: getDeviceId(),
    name: typeof navigator === 'undefined' ? 'Browser' : deviceNameFromUserAgent(navigator.userAgent),
  },
})

// ---------------------------------------------------------------------------------------------
// Accessors

/** Current session or null (non-React). */
export function getSession(): CurrentSession | null {
  return useSessionStore.getState().current
}

/** SDK instance for the signed-in user (non-React). Throws when signed out. */
export function getApi(): Api {
  const s = getSession()
  if (!s) throw new Error('No Jellyfin session')
  return s.api
}

/** Current session (re-renders on change); null when signed out. */
export function useSession(): CurrentSession | null {
  return useSessionStore((s) => s.current)
}

/** SDK instance for the signed-in user. Throws if there is no session (pages under AppShell always have one). */
export function useApi(): Api {
  const s = useSession()
  if (!s) throw new Error('useApi() used without a Jellyfin session')
  return s.api
}

// ---------------------------------------------------------------------------------------------
// Errors

export type SessionErrorKind =
  | 'invalid-url'
  | 'unreachable'
  | 'invalid-server-info'
  | 'unsupported-version'
  | 'invalid-response'
  | 'invalid-credentials'
  | 'expired'
  | 'forbidden'
  | 'cancelled'
  | 'error'

export interface TriedAddress {
  address: string
  issues: Array<'invalid-server-info' | 'unreachable' | 'unsupported-version'>
}

export class SessionError extends Error {
  kind: SessionErrorKind
  tried: TriedAddress[]
  status: number | null
  constructor(kind: SessionErrorKind, message?: string, opts: { tried?: TriedAddress[]; status?: number | null } = {}) {
    super(message ?? kind)
    this.name = 'SessionError'
    this.kind = kind
    this.tried = opts.tried ?? []
    this.status = opts.status ?? null
  }
}

function httpStatus(err: unknown): number | null {
  const s = (err as { response?: { status?: unknown } } | null)?.response?.status
  return typeof s === 'number' ? s : null
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function toSessionError(err: unknown): SessionError {
  if (err instanceof SessionError) return err
  const status = httpStatus(err)
  if (status === 401) return new SessionError('expired', errorMessage(err), { status })
  if (status === 403) return new SessionError('forbidden', errorMessage(err), { status })
  if (status == null) return new SessionError('unreachable', errorMessage(err))
  return new SessionError('error', errorMessage(err), { status })
}

// ---------------------------------------------------------------------------------------------
// 401 handling: drop the rejected token and fall back to the user list

let interceptorInstalled = false

function installUnauthorizedInterceptor() {
  if (interceptorInstalled) return
  interceptorInstalled = true
  // Every SDK Api shares axios' global instance unless one is passed, so one interceptor covers all calls.
  jellyfin.createApi('http://localhost').axiosInstance.interceptors.response.use(undefined, (err: unknown) => {
    const cur = useSessionStore.getState().current
    if (httpStatus(err) === 401 && cur?.user.accessToken) {
      const headers = (err as { config?: { headers?: Record<string, unknown> } }).config?.headers
      const auth = String(headers?.Authorization ?? headers?.authorization ?? '')
      if (auth.includes(`Token="${cur.user.accessToken}"`)) handleUnauthorized()
    }
    return Promise.reject(err)
  })
}

/** Forget the current user's token (the server rejected it); the auth guard then shows the user list. */
export function handleUnauthorized() {
  const cur = useSessionStore.getState().current
  if (!cur) return
  patchUser(cur.server.id, cur.user.id, { accessToken: null })
  useSessionStore.setState((s) => ({
    current: null,
    signedOut: { serverId: cur.server.id, userId: cur.user.id, name: cur.user.name ?? cur.userDto?.Name ?? null },
    selectedServerId: cur.server.id,
    mostRecent: { ...s.mostRecent, userId: null },
  }))
}

// ---------------------------------------------------------------------------------------------
// Server connection

/** Trims, and drops trailing slashes. Scheme/port candidates are generated by the SDK. */
export function normalizeServerInput(input: string): string {
  return input.trim().replace(/\/+$/, '')
}

function describeIssue(issue: RecommendedServerIssue): TriedAddress['issues'][number] {
  if (issue instanceof ProductNameIssue) return 'invalid-server-info'
  if (issue instanceof SystemInfoIssue) return issue.error ? 'unreachable' : 'invalid-server-info'
  if (issue instanceof SlowResponseIssue) return 'unreachable'
  if (issue instanceof VersionMissingIssue || issue instanceof VersionOutdatedIssue || issue instanceof VersionUnsupportedIssue)
    return 'unsupported-version'
  return 'unreachable'
}

function serverFromInfo(url: string, info: PublicSystemInfo): SavedServer {
  return {
    id: normalizeId(info.Id ?? '') ?? '',
    name: info.ServerName ?? null,
    url: normalizeServerInput(url),
    version: info.Version ?? null,
    lastUsed: Date.now(),
  }
}

/**
 * Resolves user input to a reachable Jellyfin server (SwitchServerViewModel.addServer): the SDK builds
 * scheme/port candidates, probes `GET /System/Info/Public` on each and scores them; the best non-BAD one wins.
 * Throws SessionError (`invalid-url`, `unreachable`, `invalid-server-info`, `unsupported-version`,
 * `invalid-response`) with the tried addresses.
 */
export async function connectToServer(input: string): Promise<{ server: SavedServer; info: PublicSystemInfo }> {
  const normalized = normalizeServerInput(input)
  if (!normalized) throw new SessionError('invalid-url')
  const candidates = jellyfin.discovery.getAddressCandidates(normalized)
  if (candidates.length === 0) throw new SessionError('invalid-url')
  const results: RecommendedServerInfo[] = await jellyfin.discovery.getRecommendedServers(
    candidates,
    RecommendedServerInfoScore.BAD,
  )
  const best = jellyfin.discovery.findBestServer(results)
  const tried = results.map((r) => ({ address: r.address, issues: r.issues.map(describeIssue) }))
  if (!best?.systemInfo) {
    const all = tried.flatMap((t) => t.issues)
    const kind = all.includes('unsupported-version')
      ? 'unsupported-version'
      : all.includes('invalid-server-info')
        ? 'invalid-server-info'
        : 'unreachable'
    throw new SessionError(kind, undefined, { tried })
  }
  const info = best.systemInfo
  // Upstream accepts only a UUID id and a finished startup wizard.
  if (!isUuid(info.Id) || info.StartupWizardCompleted !== true) {
    throw new SessionError('invalid-response', undefined, { tried })
  }
  return { server: serverFromInfo(best.address, info), info }
}

/** Probe a known server (picker status), 6 s timeout. */
export async function getPublicSystemInfo(url: string, timeout = PROBE_TIMEOUT_MS): Promise<PublicSystemInfo> {
  try {
    const res = await getSystemApi(jellyfin.createApi(url)).getPublicSystemInfo({ timeout })
    return res.data
  } catch (err) {
    throw toSessionError(err)
  }
}

/** `addAndChangeServer`: save the server, clear the current user and show its user list. */
export function selectServer(server: SavedServer) {
  upsertServer({ ...server, lastUsed: Date.now() })
  useSessionStore.setState({
    current: null,
    selectedServerId: server.id,
    mostRecent: { serverId: server.id, userId: null },
  })
}

/** Go back to the server list (keeps saved data). */
export function clearSelectedServer() {
  useSessionStore.setState({ current: null, selectedServerId: null })
}

// ---------------------------------------------------------------------------------------------
// Users

/** The sign-in page's list of people: waits for a busy server (`BUSY_SERVER_TIMEOUT_MS`). */
export async function getPublicUsers(server: SavedServer, timeout = BUSY_SERVER_TIMEOUT_MS): Promise<UserDto[]> {
  try {
    const res = await getUserApi(jellyfin.createApi(server.url)).getPublicUsers({ timeout })
    return res.data
  } catch (err) {
    throw toSessionError(err)
  }
}

export async function getQuickConnectEnabled(server: SavedServer, timeout = PROBE_TIMEOUT_MS): Promise<boolean> {
  try {
    const res = await getAuthenticationApi(jellyfin.createApi(server.url)).getQuickConnectEnabled({ timeout })
    return res.data === true
  } catch {
    return false
  }
}

/**
 * How long `GET /Users/Me` may take. Web: a Jellyfin whose database is busy answered after almost a minute, with
 * nothing but the loading screen meanwhile. Longer than the probes (PROBE_TIMEOUT_MS): a slow answer is still a
 * good one, and the loading screen offers Retry well before this.
 */
export const CURRENT_USER_TIMEOUT_MS = 20_000

const fetchCurrentUser = (api: Api): Promise<UserDto> => getUserApi(api).getCurrentUser({ timeout: CURRENT_USER_TIMEOUT_MS }).then((r) => r.data)

/**
 * `changeUser(server, user)` (ServerRepository.kt:94-130): validate the token with `GET /Users/Me`,
 * refresh server name/version, persist both, remember as most recent and publish the session.
 * Web: both requests go out at once (each is a round trip plus a CORS preflight over the internet), and a caller
 * that already has them in flight passes them in (`pre`: start-up asks before the server's identity is confirmed).
 */
export async function changeUser(
  server: SavedServer,
  user: SavedUser,
  pre: { me?: Promise<UserDto>; info?: PublicSystemInfo | null } = {},
): Promise<CurrentSession> {
  if (!user.accessToken) throw new SessionError('expired')
  const api = jellyfin.createApi(server.url, user.accessToken)
  const infoAsked =
    pre.info !== undefined
      ? Promise.resolve(pre.info)
      : getSystemApi(api)
          .getPublicSystemInfo({ timeout: PROBE_TIMEOUT_MS })
          .then((r) => r.data)
          .catch(() => null)
  let me: UserDto
  try {
    me = await (pre.me ?? fetchCurrentUser(api))
  } catch (err) {
    const e = toSessionError(err)
    if (e.kind === 'expired') patchUser(server.id, user.id, { accessToken: null })
    throw e
  }
  const info = await infoAsked
  const now = Date.now()
  const srv: SavedServer = {
    ...server,
    name: info?.ServerName ?? server.name,
    version: info?.Version ?? server.version,
    lastUsed: now,
  }
  const usr: SavedUser = {
    ...user,
    id: normalizeId(me.Id ?? user.id) ?? user.id,
    serverId: srv.id,
    name: me.Name ?? user.name,
    primaryImageTag: me.PrimaryImageTag ?? null,
    lastUsed: now,
  }
  upsertServer(srv)
  upsertUser(storedForm(usr))
  const current: CurrentSession = { server: srv, user: usr, userDto: me, api }
  useSessionStore.setState({
    current,
    selectedServerId: srv.id,
    signedOut: null,
    mostRecent: { serverId: srv.id, userId: usr.id },
  })
  return current
}

/** Builds/updates the saved user from an AuthenticationResult and becomes that user. */
/**
 * `remember`: false = "Stay signed in on this device" unticked: the profile asks for its password next time and no
 * token is written to storage (F6). Missing = the profile keeps the protection it had.
 */
async function adoptAuthResult(server: SavedServer, result: AuthenticationResult, remember?: boolean): Promise<CurrentSession> {
  const token = result.AccessToken
  const userId = normalizeId(result.User?.Id)
  if (!token || !userId || (result.ServerId && !isUuid(result.ServerId))) {
    throw new SessionError('invalid-response')
  }
  const serverId = normalizeId(result.ServerId) ?? server.id
  const srv: SavedServer = { ...server, id: serverId, name: server.name ?? result.User?.ServerName ?? null }
  const existing = getUser(serverId, userId)
  const user: SavedUser = {
    id: userId,
    serverId,
    name: result.User?.Name ?? existing?.name ?? null,
    accessToken: token,
    primaryImageTag: result.User?.PrimaryImageTag ?? null,
    // "if the server authenticated, always remove the PIN" (ServerRepository)
    pin: null,
    requireLogin: remember === undefined ? (existing?.requireLogin ?? false) : !remember,
    lastUsed: Date.now(),
  }
  upsertServer(srv)
  upsertUser(storedForm(user))
  return changeUser(srv, user)
}

/** `POST /Users/AuthenticateByName`. 401 -> SessionError('invalid-credentials'). */
export async function loginWithPassword(server: SavedServer, username: string, password: string, opts: { remember?: boolean } = {}): Promise<CurrentSession> {
  let result: AuthenticationResult
  try {
    const res = await getAuthenticationApi(jellyfin.createApi(server.url)).authenticateUserByName({
      authenticateUserByName: { Username: username, Pw: password },
    })
    result = res.data
  } catch (err) {
    if (httpStatus(err) === 401) throw new SessionError('invalid-credentials', undefined, { status: 401 })
    throw toSessionError(err)
  }
  return adoptAuthResult(server, result, opts.remember)
}

export interface QuickConnectRequest {
  secret: string
  code: string
}

/** `POST /QuickConnect/Initiate`. */
export async function initiateQuickConnect(server: SavedServer): Promise<QuickConnectRequest> {
  try {
    const res = await getAuthenticationApi(jellyfin.createApi(server.url)).initiateQuickConnect()
    if (!res.data.Secret || !res.data.Code) throw new SessionError('invalid-response')
    return { secret: res.data.Secret, code: res.data.Code }
  } catch (err) {
    throw toSessionError(err)
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new SessionError('cancelled'))
    const id = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(id)
      reject(new SessionError('cancelled'))
    })
  })
}

/**
 * Polls `GET /QuickConnect/Connect?secret=` every 5 s until authorized, then exchanges the secret
 * (`POST /Users/AuthenticateWithQuickConnect`) and becomes that user. Abort with the signal.
 */
export async function waitForQuickConnect(
  server: SavedServer,
  secret: string,
  signal?: AbortSignal,
): Promise<CurrentSession> {
  const auth = getAuthenticationApi(jellyfin.createApi(server.url))
  for (;;) {
    if (signal?.aborted) throw new SessionError('cancelled')
    let authenticated = false
    try {
      authenticated = (await auth.getQuickConnectState({ secret }, { signal })).data.Authenticated === true
    } catch (err) {
      if (signal?.aborted) throw new SessionError('cancelled')
      throw toSessionError(err)
    }
    if (authenticated) {
      try {
        const res = await auth.authenticateWithQuickConnect({ quickConnectDto: { Secret: secret } }, { signal })
        return await adoptAuthResult(server, res.data)
      } catch (err) {
        throw toSessionError(err)
      }
    }
    await sleep(QUICK_CONNECT_POLL_MS, signal)
  }
}

/**
 * `trySwitchUser` for a saved user whose token is usable. Callers check `needsLogin`/`needsPin`
 * first (SwitchUserContent click rules).
 */
export async function switchUser(server: SavedServer, user: SavedUser): Promise<CurrentSession> {
  return changeUser(server, user)
}

export const needsLogin = (u: SavedUser) => !u.accessToken || u.requireLogin
export const needsPin = (u: SavedUser) => !needsLogin(u) && !!u.pin?.trim()

/** Adopt a token obtained elsewhere (dev session helper). */
export async function signInWithToken(serverUrl: string, info: PublicSystemInfo, user: UserDto, accessToken: string) {
  const server = serverFromInfo(serverUrl, info)
  upsertServer(server)
  const id = normalizeId(user.Id) ?? ''
  const existing = getUser(server.id, id)
  const saved: SavedUser = {
    id,
    serverId: server.id,
    name: user.Name ?? null,
    accessToken,
    primaryImageTag: user.PrimaryImageTag ?? null,
    pin: existing?.pin ?? null,
    requireLogin: existing?.requireLogin ?? false,
    lastUsed: Date.now(),
  }
  upsertUser(saved)
  return changeUser(server, saved)
}

/**
 * Leave the current user without revoking the token (upstream "Switch user": `switchServerOrUser()`).
 * Upstream also forgets the most recent server; the web keeps it so a reload lands on that server's user list.
 */
export function leaveUser() {
  // A session whose token was never stored (F6) cannot be opened again from this browser: end it on the server too.
  const cur = useSessionStore.getState().current
  const stored = cur ? getUser(cur.server.id, cur.user.id) : null
  if (cur?.user.accessToken && !stored?.accessToken) {
    void getSessionApi(cur.api).reportSessionEnded({ timeout: PROBE_TIMEOUT_MS }).catch(() => undefined)
    // ... and its Seerr session (Discover), whose cookie would outlive it (security review N7). Loaded on demand.
    const { id: serverId } = cur.server
    const { id: userId } = cur.user
    void import('./seerr/session').then((m) => m.endSeerrSessionOf(serverId, userId)).catch(() => undefined)
  }
  useSessionStore.setState((s) => ({
    current: null,
    selectedServerId: s.current?.server.id ?? s.selectedServerId,
    mostRecent: { ...s.mostRecent, userId: null },
  }))
}

/**
 * Explicit sign-out: revoke the token on the server (`POST /Sessions/Logout`; upstream never calls it,
 * W/data/ServerRepository.kt) and forget it locally.
 */
export async function signOut(target?: { server: SavedServer; user: SavedUser }) {
  const cur = getSession()
  // A saved user from the user list (after the drawer's "switch user" left it), or the current session.
  const isCurrent = !target || (!!cur && cur.server.id === target.server.id && cur.user.id === target.user.id)
  const serverId = target?.server.id ?? cur?.server.id
  const userId = target?.user.id ?? cur?.user.id
  if (!serverId || !userId) return
  const api = isCurrent ? cur?.api : target.user.accessToken ? jellyfin.createApi(target.server.url, target.user.accessToken) : null
  try {
    if (api) await getSessionApi(api).reportSessionEnded({ timeout: PROBE_TIMEOUT_MS })
  } catch {
    // offline or already invalid: forgetting locally is enough
  }
  patchUser(serverId, userId, { accessToken: null })
  if (isCurrent) leaveUser()
}

/** `removeUser`: delete the saved user; if current, end the session. */
export function removeUser(serverId: string, userId: string) {
  const key = userKey(serverId, userId)
  useSessionStore.setState((s) => {
    const users = { ...s.users }
    delete users[key]
    const isCurrent = s.current && userKey(s.current.server.id, s.current.user.id) === key
    const isRecent = s.mostRecent.userId && userKey(s.mostRecent.serverId ?? '', s.mostRecent.userId) === key
    return {
      users,
      current: isCurrent ? null : s.current,
      mostRecent: isRecent ? { ...s.mostRecent, userId: null } : s.mostRecent,
    }
  })
}

/** `removeServer`: delete the server and its users; if current, end the session. */
export function removeServer(serverId: string) {
  const id = normalizeId(serverId)
  useSessionStore.setState((s) => {
    const servers = { ...s.servers }
    delete servers[id]
    const users = Object.fromEntries(Object.entries(s.users).filter(([, u]) => u.serverId !== id))
    const isCurrent = s.current?.server.id === id
    return {
      servers,
      users,
      current: isCurrent ? null : s.current,
      selectedServerId: s.selectedServerId === id ? null : s.selectedServerId,
      mostRecent: s.mostRecent.serverId === id ? { serverId: null, userId: null } : s.mostRecent,
    }
  })
}

// ---------------------------------------------------------------------------------------------
// Startup

/** Preset mode (/config.json `serverUrl`): resolve the server once; returns null when unreachable. */
export async function ensurePresetServer(): Promise<SavedServer | null> {
  return (await presetServer()).server
}

/** ensurePresetServer, with the server's public info when it answered (start-up reuses it). */
async function presetServer(): Promise<{ server: SavedServer | null; info: PublicSystemInfo | null }> {
  const cfg = getAppConfig()
  if (!cfg.serverUrl) return { server: null, info: null }
  const url = normalizeServerInput(cfg.serverUrl)
  const known = Object.values(useSessionStore.getState().servers).find((s) => s.url === url)
  try {
    const info = await getPublicSystemInfo(url)
    const server = { ...serverFromInfo(url, info), name: info.ServerName ?? cfg.serverName ?? null }
    if (!isUuid(info.Id)) throw new SessionError('invalid-response')
    upsertServer(server)
    useSessionStore.setState({ presetServerId: server.id, selectedServerId: server.id })
    return { server, info }
  } catch {
    if (known) {
      useSessionStore.setState({ presetServerId: known.id, selectedServerId: known.id })
      return { server: known, info: null }
    }
    useSessionStore.setState({ presetServerId: null })
    return { server: null, info: null }
  }
}

/**
 * Web: the stored user's `GET /Users/Me`, sent alongside the preset server's check instead of after it (each is a
 * round trip plus a CORS preflight over the internet). Used only when start-up then picks that same server, user
 * and token; otherwise it is dropped.
 */
/** What start-up knows before the stored user is confirmed: listeners may send that user's first requests early. */
export interface SessionCandidate {
  serverId: string
  userId: string
  api: Api
}
const candidateListeners: ((c: SessionCandidate) => void)[] = []

/**
 * Experiment (perf/exotic): `fn` runs once start-up has picked the stored user it is about to confirm, so it can
 * send that user's first requests alongside `GET /Users/Me` (query keys: `[serverId, userId, ...]`, as `qk()`
 * gives once the session is set). Nothing runs for a user who must sign in again.
 */
export function onSessionCandidate(fn: (c: SessionCandidate) => void) {
  candidateListeners.push(fn)
}

function earlyCurrentUser(serverUrl: string | undefined) {
  const { servers, mostRecent } = useSessionStore.getState()
  const url = serverUrl ? normalizeServerInput(serverUrl) : null
  const server = url ? Object.values(servers).find((s) => s.url === url) : getServer(mostRecent.serverId)
  if (!server || !mostRecent.userId || mostRecent.serverId !== server.id) return null
  const user = getUser(server.id, mostRecent.userId)
  if (!user || isProtected(user) || !user.accessToken) return null
  const api = jellyfin.createApi(server.url, user.accessToken)
  const me = fetchCurrentUser(api)
  // awaited later or never: its failure is changeUser's to report, not an unhandled rejection
  me.catch(() => {})
  for (const fn of candidateListeners) {
    try {
      fn({ serverId: server.id, userId: user.id, api })
    } catch {
      // an early request is only a head start
    }
  }
  return { serverId: server.id, url: server.url, userId: user.id, token: user.accessToken, me, server, user, api }
}

export interface StartupOptions {
  /** AppPreferences.signInAutomatically */
  signInAutomatically: boolean
}

/**
 * `handleAppStart` + `restoreLastSession` (MainActivity.kt:559-584, ServerRepository.kt:133-168):
 * restore the most recent unprotected user when auto sign-in is on; otherwise preselect the most
 * recent server so the user list shows.
 */
let startupOptions: StartupOptions | null = null
let startupRun = 0

/** The loading screen's Retry: start-up again, from the beginning (an older run still waiting may answer first). */
export function retryStartup(): void {
  if (!startupOptions) return
  useSessionStore.setState({ startupStalled: false })
  void initSession(startupOptions)
}

/** The loading screen's way out when the server stays silent: the user list, with every sign-in kept. */
export function giveUpStartup(): void {
  startupRun++
  useSessionStore.setState({ startupStalled: false, status: 'ready' })
}

export async function initSession(opts: StartupOptions): Promise<void> {
  startupOptions = opts
  const run = ++startupRun
  const latest = () => run === startupRun
  let stalled = false
  installUnauthorizedInterceptor()
  try {
    await loadAppConfig()
    const serverUrl = getAppConfig().serverUrl
    const early = opts.signInAutomatically ? earlyCurrentUser(serverUrl) : null
    // Experiment (perf/exotic): a repeat visit starts from this user's last snapshot (sessionSnapshot.ts) at once;
    // the checks below then confirm it and every page refreshes what it shows.
    const snap = early ? loadSnapshot(early.serverId, early.userId) : null
    if (early && snap) {
      restoreSnapshot(queryClient, snap, early.serverId, early.userId)
      useSessionStore.setState({
        current: { server: early.server, user: early.user, userDto: snap.userDto, api: early.api },
        selectedServerId: early.serverId,
        status: 'ready',
      })
    }
    // the snapshot's session ends unless the checks below confirm it (or the server could not be asked)
    const dropSnapshotSession = () => {
      if (snap && early && useSessionStore.getState().current?.api === early.api) useSessionStore.setState({ current: null })
    }
    const presetResult = serverUrl ? await presetServer() : null
    const preset = presetResult?.server ?? null
    const { mostRecent } = useSessionStore.getState()
    const server = preset ?? getServer(mostRecent.serverId)
    if (!server) return dropSnapshotSession()
    useSessionStore.setState({ selectedServerId: server.id })
    if (!opts.signInAutomatically || !mostRecent.userId || mostRecent.serverId !== server.id) return dropSnapshotSession()
    const user = getUser(server.id, mostRecent.userId)
    if (!user || isProtected(user) || !user.accessToken) return dropSnapshotSession()
    const sameAsEarly = early && early.serverId === server.id && early.url === server.url && early.userId === user.id && early.token === user.accessToken
    if (!sameAsEarly) dropSnapshotSession()
    try {
      await changeUser(server, user, {
        ...(sameAsEarly ? { me: early.me } : {}),
        // the preset check just read the server's public info: no need to ask again
        ...(presetResult?.info && presetResult.server?.id === server.id ? { info: presetResult.info } : {}),
      })
    } catch (err) {
      const e = toSessionError(err)
      if (e.kind === 'expired' || e.kind === 'forbidden') {
        // revoked, or the account disabled or locked: the user list says so (a 403 keeps the token, see `signedOut`)
        useSessionStore.setState({ signedOut: { serverId: server.id, userId: user.id, name: user.name } })
        dropSnapshotSession()
      }
      // No answer (timeout, network): the saved sign-in stays. A session started from the snapshot keeps showing
      // its pages (they ask again when they can); otherwise the loading screen offers Retry, instead of the user
      // list as if the user had been signed out.
      else if (e.kind === 'unreachable' && !(snap && early && useSessionStore.getState().current?.api === early.api)) stalled = true
    }
  } finally {
    // any run that got an answer finishes start-up (an older one may answer before a Retry's); only the newest
    // may report that the server is silent
    if (!stalled) useSessionStore.setState({ status: 'ready', startupStalled: false })
    else if (latest()) useSessionStore.setState({ startupStalled: true })
  }
}
