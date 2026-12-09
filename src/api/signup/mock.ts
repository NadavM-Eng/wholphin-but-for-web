// In-memory stand-in for the sign-up server: the shared engine with plain secrets, latency and injected errors, for development (VITE_SIGNUP_MOCK=1) and tests.
import { createSignupEngine, type SignupData, type SignupRecord } from './engine.ts'
import { SignupError } from './errors.ts'
import { FIXTURE_ADMIN, fixtureSeeds, fixtureSettings } from './fixtures.ts'
import type { MailState, RequestKind, SignupAdminApi, SignupApi, SignupErrorCode, SignupRow, SignupSettings, SignupState } from './types.ts'

export interface MockSignupOptions {
  /** Clock in epoch milliseconds (tests move it forward). */
  now?: () => number
  /** Artificial latency of every call. */
  delayMs?: number
  /** The administrator the admin routes act as; null answers `unauthorized`. */
  adminId?: string | null
  /** Whether the server has mail configured, and whether sending succeeds. */
  mailConfigured?: boolean
  mailWorks?: boolean
  /** Base of the set-up links; defaults to this page's origin. */
  publicUrl?: string
  /** Start with the fixtures or with nothing. */
  seed?: 'fixtures' | 'empty'
  /** Changes to the fixture settings (which start closed, as a real server): e.g. `{ open: true }` for the form. */
  settings?: Partial<SignupSettings>
}

/** A request put straight into the mock (e2e: a reset for a throwaway account, then a real approval). */
export interface MockAddRequest {
  kind?: RequestKind
  username: string
  language?: string
  note?: string
  deviceId?: string | null
  deviceName?: string | null
  state?: SignupState
}

/** Handles for tests and for poking the mock from the browser console in development. */
export interface MockSignupControl {
  setAdmin(id: string | null): void
  setMail(configured: boolean, works: boolean): void
  setDelay(ms: number): void
  /** The next call fails with this code, whatever it is. */
  failNext(code: SignupErrorCode, message?: string): void
  reset(seed?: 'fixtures' | 'empty'): void
  /** The person's current ticket for a request (the real server cannot tell). */
  ticketOf(id: string): string | null
  /** All requests as the admin list would show them, without running the clock rules. */
  snapshot(): SignupRow[]
  /** Puts a request in directly, whatever the settings say (no bot check, no cap). Answers its id and ticket. */
  add(req: MockAddRequest): { id: string; ticket: string }
  /** Changes the settings directly (development and e2e: e.g. `{ open: true, resetOpen: true }`). */
  setSettings(patch: Partial<SignupSettings>): void
  /** The administrator routes of this mock (development and browser checks: approve a request from the console). */
  adminApi: SignupAdminApi
}

export type MockSignupApi = SignupApi & { control: MockSignupControl }

function randomToken(bytes: number): string {
  const b = new Uint8Array(bytes)
  globalThis.crypto.getRandomValues(b)
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function randomId(): string {
  const b = new Uint8Array(16)
  globalThis.crypto.getRandomValues(b)
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
}

/**
 * A mock of `/wh-api/signup` running the same engine as the server (src/api/signup/engine.ts), so both answer alike.
 * Differences: secrets are kept plain, there is no proof-of-work check (any non-empty `altcha` passes) and no rate limit.
 */
export function createMockSignupApi(opts: MockSignupOptions = {}): MockSignupApi {
  const now = opts.now ?? (() => Date.now())
  let delayMs = opts.delayMs ?? 0
  let adminId: string | null = opts.adminId === undefined ? FIXTURE_ADMIN : opts.adminId
  let mailConfigured = opts.mailConfigured ?? true
  let mailWorks = opts.mailWorks ?? true
  const publicUrl = (opts.publicUrl ?? (typeof location === 'undefined' ? 'http://localhost:5173' : location.origin)).replace(/\/+$/, '')
  let injected: { code: SignupErrorCode; message: string } | null = null

  const data: SignupData = { settings: fixtureSettings(), requests: [] }
  const engine = createSignupEngine(data, {
    now,
    randomToken,
    randomId,
    ticketKey: (ticket) => ticket,
    seal: (plain) => plain,
    unseal: (sealed) => sealed,
    emailKey: (email) => email,
    mailConfigured: () => mailConfigured,
    sendMail: (): MailState => (mailWorks ? 'sent' : 'failed'),
    publicUrl: () => publicUrl,
  })

  function load(seed: 'fixtures' | 'empty') {
    data.requests = seed === 'fixtures' ? fixtureSeeds(now()) : []
    data.settings = { ...fixtureSettings(), ...opts.settings }
  }
  load(opts.seed ?? 'fixtures')

  // The live channel (as the server's): a change counter and the watchers it wakes.
  let rev = 0
  const watchers = new Set<() => void>()
  const changed = () => {
    rev++
    for (const w of [...watchers]) w()
  }

  /** Every call: latency, an injected failure, then the engine (which applies the clock rules itself). */
  async function call<T>(fn: () => T): Promise<T> {
    if (delayMs > 0) await new Promise((res) => setTimeout(res, delayMs))
    if (injected) {
      const e = injected
      injected = null
      throw new SignupError(e.code, e.message)
    }
    const before = JSON.stringify(data)
    const out = fn()
    if (JSON.stringify(data) !== before) queueMicrotask(changed)
    return out
  }

  /** Follows until `signal` aborts: `wake` after every change and every 30 s (time alone changes a status). */
  function follow(wake: () => boolean, signal: AbortSignal, onStatus?: (up: boolean) => void): Promise<void> {
    return new Promise<void>((resolve) => {
      const check = () => {
        if (!wake()) end()
      }
      const timer = setInterval(check, 30_000)
      const end = () => {
        watchers.delete(check)
        clearInterval(timer)
        signal.removeEventListener('abort', end)
        onStatus?.(false)
        resolve()
      }
      if (signal.aborted) return end()
      watchers.add(check)
      signal.addEventListener('abort', end)
      onStatus?.(true)
    })
  }

  function as<T>(fn: (me: string) => T): Promise<T> {
    return call(() => {
      const me = adminId
      if (!me) throw new SignupError('unauthorized', 'Sign in as an administrator')
      return fn(me)
    })
  }

  const a = engine.admin
  const admin: SignupAdminApi = {
    count: () => as(() => a.count()),
    list: (states) => as(() => a.list(states)),
    begin: (id, body) => as((me) => a.begin(me, id, body)),
    progress: (id, body) => as((me) => a.progress(me, id, body)),
    approve: (id, body) => as((me) => a.approve(me, id, body)),
    abandon: (id) => as((me) => a.abandon(me, id)),
    reject: (id, body) => as((me) => a.reject(me, id, body)),
    link: (id, body) => as((me) => a.link(me, id, body)),
    renew: (id, body) => as((me) => a.renew(me, id, body)),
    resendMail: (id) => as((me) => a.resendMail(me, id)),
    remove: (id) => as((me) => a.remove(me, id)),
    getSettings: () => as(() => a.getSettings()),
    putSettings: (s) => as(() => a.putSettings(s)),
    events: (onChange, signal, onStatus) => {
      let last = rev
      queueMicrotask(() => onChange(rev))
      return follow(
        () => {
          if (rev !== last) {
            last = rev
            onChange(rev)
          }
          return true
        },
        signal,
        onStatus,
      )
    },
  }

  const api: SignupApi = {
    info: () => call(() => engine.info()),
    // Not a real proof of work: any non-empty `altcha` passes in the mock.
    challenge: () => call(() => ({ parameters: { algorithm: 'SHA-256', nonce: 'mock', salt: 'mock', cost: 1, keyLength: 32, keyPrefix: '00' }, signature: 'mock' })),
    submit: (body) => call(() => engine.submit(body)),
    requestReset: (body) => call(() => engine.requestReset(body)),
    status: (ticket) => call(() => engine.status(ticket)),
    claim: (ticket) => call(() => engine.claim(ticket)),
    done: (ticket) => call(() => engine.done(ticket)),
    withdraw: (ticket) => call(() => engine.withdraw(ticket)),
    askNewLink: (ticket) => call(() => engine.askNewLink(ticket)),
    events: async (ticket, onChange, signal, onStatus) => {
      const read = () => {
        try {
          return JSON.stringify(engine.status(ticket))
        } catch {
          return null
        }
      }
      let last = read()
      // a ticket the mock does not know: nothing to follow (the server answers 404)
      if (last === null) return
      queueMicrotask(onChange)
      await follow(
        () => {
          const now = read()
          if (now === null) return false
          if (now !== last) {
            last = now
            onChange()
          }
          return true
        },
        signal,
        onStatus,
      )
    },
    admin,
  }

  const control: MockSignupControl = {
    adminApi: admin,
    setAdmin: (id) => {
      adminId = id
    },
    setMail: (configured, works) => {
      mailConfigured = configured
      mailWorks = works
    },
    setDelay: (ms) => {
      delayMs = ms
    },
    failNext: (code, message) => {
      injected = { code, message: message ?? `Injected ${code}` }
    },
    reset: (seed = 'fixtures') => {
      load(seed)
      changed()
    },
    ticketOf: (id) => data.requests.find((r) => r.id === id)?.ticketKey ?? null,
    snapshot: () => data.requests.map((r) => engine.toRow(r)),
    setSettings: (patch) => {
      data.settings = { ...data.settings, ...patch, version: data.settings.version + 1 }
      changed()
    },
    add: (req) => {
      const ticket = randomToken(32)
      const r: SignupRecord = {
        id: randomId(),
        kind: req.kind ?? 'signup',
        state: req.state ?? 'pending',
        createdAt: now(),
        username: req.username.normalize('NFC'),
        language: req.language ?? 'en',
        note: req.note ?? '',
        email: null,
        emailKey: null,
        deviceId: req.deviceId ?? null,
        deviceName: req.deviceName ?? null,
        lease: null,
        jellyfinUserId: null,
        presets: [],
        decidedAt: null,
        decidedBy: null,
        doneAt: null,
        closedAt: null,
        mailState: 'none',
        oneTimeExpiresAt: null,
        oneTimePassword: null,
        ticketKey: ticket,
      }
      data.requests.push(r)
      changed()
      return { id: r.id, ticket }
    },
  }

  return { ...api, control }
}

let shared: MockSignupApi | null = null

/**
 * The one mock the app uses in development, seeded with the fixtures and a little latency.
 * Its control is also on `globalThis.__wwSignupMock` for the browser console (e.g. `__wwSignupMock.setAdmin('fx-admin-b')`).
 */
export function sharedMockSignupApi(): MockSignupApi {
  if (!shared) {
    // a test page may set this before the app loads, to start with sign-ups or resets open
    const preset = (globalThis as { __wwSignupMockSettings?: Partial<SignupSettings> }).__wwSignupMockSettings
    shared = createMockSignupApi({ delayMs: 250, settings: preset })
    Object.assign(globalThis, { __wwSignupMock: shared.control })
  }
  return shared
}
