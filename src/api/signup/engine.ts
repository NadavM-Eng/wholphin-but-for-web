// The sign-up and reset state machine shared by the in-memory mock and the real server: requests, leases, idempotent decisions, clock rules, erasing and errors.
// Imports carry the .ts extension because server/ (Node, nodenext) imports this file too.
import { SignupError } from './errors.ts'
import {
  LEASE_MS,
  MIN_FILL_MS,
  NOTE_MAX,
  ONE_TIME_MS,
  PENDING_MS,
  ERASE_AFTER_MS,
  DEVICE_ID_MAX,
  DEVICE_NAME_MAX,
  isValidResetName,
  isValidUsername,
  sameName,
  type ApproveBody,
  type BeginBody,
  type Deliver,
  type LinkBody,
  type LinkResult,
  type MailState,
  type NotifyMode,
  type ProgressBody,
  type PublicSignupState,
  type RejectBody,
  type RenewBody,
  type RequestKind,
  type ResetSubmitBody,
  type SignupClaim,
  type SignupCount,
  type SignupErrorCode,
  type SignupInfo,
  type SignupRow,
  type SignupSettings,
  type SignupState,
  type SignupStatus,
  type SignupSubmitBody,
} from './types.ts'

/** One stored request. Times are epoch milliseconds. Secret and personal fields hold whatever the deps store. */
export interface SignupRecord {
  id: string
  kind: RequestKind
  state: SignupState
  createdAt: number
  username: string
  language: string
  note: string
  /** The email as `deps.seal` stored it (encrypted on the server), or null. */
  email: string | null
  /** `deps.emailKey` of the lower-cased email: finds an older request from the same address without reading it. */
  emailKey: string | null
  /** Reset requests: what the asking browser said about itself (not verifiable). */
  deviceId: string | null
  deviceName: string | null
  lease: { by: string; until: number } | null
  jellyfinUserId: string | null
  presets: string[]
  decidedAt: number | null
  decidedBy: string | null
  doneAt: number | null
  /** When the request reached a final state (done, rejected, withdrawn, expired); personal fields go 30 days later. */
  closedAt: number | null
  mailState: MailState
  oneTimeExpiresAt: number | null
  /** The one-time password as `deps.seal` stored it, or null. */
  oneTimePassword: string | null
  /** `deps.ticketKey` of the person's ticket (a SHA-256 on the server), or null. */
  ticketKey: string | null
  /** When the person asked for a new link after the old one expired (absent in older files). */
  linkAskedAt?: number | null
  /** How the approval was handed over (absent in older files). */
  deliver?: Deliver | null
}

/** Everything the store keeps for sign-up. */
export interface SignupData {
  settings: SignupSettings
  requests: SignupRecord[]
}

/** What differs between the mock and the server: clock, randomness, how secrets are kept, mail. All synchronous. */
export interface EngineDeps {
  now(): number
  /** `bytes` random bytes, base64url. */
  randomToken(bytes: number): string
  /** A new request id (16 random bytes, hex). */
  randomId(): string
  ticketKey(ticket: string): string
  seal(plain: string): string
  unseal(sealed: string): string
  emailKey(email: string): string
  /** True when outgoing mail is set up. */
  mailConfigured(): boolean
  /** Sends (or queues) the decision to the person; answers the resulting mail state. Only called with an email and mail set up. */
  sendMail(record: SignupRecord, what: 'approved' | 'rejected'): MailState
  /** The app's public address, for set-up links (never taken from a request). */
  publicUrl(): string
}

export const NOTIFY_MODES: readonly NotifyMode[] = ['off', 'each', 'daily']
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** One-time passwords shorter than this are refused (the admin panel makes 32 characters). */
export const ONE_TIME_MIN = 16
const OPEN_STATES: readonly SignupState[] = ['pending', 'approving', 'unfinished', 'approved']
const FINAL_STATES: readonly SignupState[] = ['done', 'rejected', 'withdrawn', 'expired']

/** The settings a new server starts with: everything closed until the owner opens it (owner, 2026-12-08). */
export function defaultSignupSettings(): SignupSettings {
  return {
    version: 1,
    open: false,
    resetOpen: false,
    maxPending: 25,
    maxPendingResets: 25,
    askEmail: false,
    requireEmail: false,
    requireNote: true,
    lockoutAfter: -1,
    languages: ['he', 'en'],
    presetsByLanguage: {},
    notify: { mode: 'off', hour: 9, to: null },
  }
}

/** A deep copy holding only the known fields (a client that sends more keeps none of it stored). */
export function copySettings(s: SignupSettings): SignupSettings {
  return {
    version: s.version,
    open: s.open,
    resetOpen: s.resetOpen,
    maxPending: s.maxPending,
    maxPendingResets: s.maxPendingResets,
    askEmail: s.askEmail,
    requireEmail: s.requireEmail,
    requireNote: s.requireNote,
    lockoutAfter: s.lockoutAfter,
    languages: [...s.languages],
    presetsByLanguage: Object.fromEntries(Object.entries(s.presetsByLanguage).map(([k, v]) => [k, [...v]])),
    notify: { mode: s.notify.mode, hour: s.notify.hour, to: s.notify.to },
  }
}

const isBool = (v: unknown): v is boolean => typeof v === 'boolean'
const isCap = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 1000

/** True for a settings object the server may store (types and ranges, not only shape). */
export function validSettings(s: unknown): s is SignupSettings {
  if (!s || typeof s !== 'object') return false
  const o = s as Partial<SignupSettings>
  return (
    Number.isInteger(o.version) &&
    isBool(o.open) &&
    isBool(o.resetOpen) &&
    isCap(o.maxPending) &&
    isCap(o.maxPendingResets) &&
    isBool(o.askEmail) &&
    isBool(o.requireEmail) &&
    isBool(o.requireNote) &&
    Number.isInteger(o.lockoutAfter) &&
    (o.lockoutAfter === -1 || ((o.lockoutAfter as number) >= 1 && (o.lockoutAfter as number) <= 1000)) &&
    Array.isArray(o.languages) &&
    o.languages.length > 0 &&
    o.languages.length <= 20 &&
    o.languages.every((l) => typeof l === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(l)) &&
    !!o.presetsByLanguage &&
    typeof o.presetsByLanguage === 'object' &&
    Object.values(o.presetsByLanguage).every((v) => Array.isArray(v) && v.every((p) => typeof p === 'string' && p.length <= 64)) &&
    !!o.notify &&
    NOTIFY_MODES.includes(o.notify.mode) &&
    Number.isInteger(o.notify.hour) &&
    o.notify.hour >= 0 &&
    o.notify.hour <= 23 &&
    (o.notify.to === null || (typeof o.notify.to === 'string' && o.notify.to.length <= 254))
  )
}

function fail(code: SignupErrorCode, message: string): never {
  throw new SignupError(code, message)
}

const iso = (ms: number | null): string | null => (ms == null ? null : new Date(ms).toISOString())

/** A record with every optional field empty. */
export function blankRecord(base: Pick<SignupRecord, 'id' | 'state' | 'createdAt' | 'username' | 'language' | 'note'> & Partial<SignupRecord>): SignupRecord {
  return {
    kind: 'signup',
    email: null,
    emailKey: null,
    deviceId: null,
    deviceName: null,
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
    ticketKey: null,
    ...base,
  }
}

function erasePersonal(r: SignupRecord) {
  r.username = ''
  r.note = ''
  r.email = null
  r.emailKey = null
  r.deviceId = null
  r.deviceName = null
}

/** The operations of the sign-up API, synchronous; the admin ones take the acting administrator's Jellyfin user id. */
export interface SignupEngine {
  info(): SignupInfo
  submit(body: SignupSubmitBody): { ticket: string }
  requestReset(body: ResetSubmitBody): { ticket: string }
  /**
   * True when the form would replace this browser's own pending request for the same name and kind (owner: people
   * may ask as often as they like; a repeat adds no row, so the server's per-address limits do not apply to it).
   */
  wouldReplace(kind: RequestKind, body: { username?: unknown; deviceId?: unknown }): boolean
  status(ticket: string): SignupStatus
  claim(ticket: string): SignupClaim
  done(ticket: string): void
  withdraw(ticket: string): void
  askNewLink(ticket: string): void
  admin: {
    count(): SignupCount
    list(states?: readonly SignupState[]): SignupRow[]
    begin(me: string, id: string, body: BeginBody): SignupRow
    progress(me: string, id: string, body: ProgressBody): SignupRow
    approve(me: string, id: string, body: ApproveBody): SignupRow
    abandon(me: string, id: string): SignupRow
    reject(me: string, id: string, body: RejectBody): SignupRow
    link(me: string, id: string, body: LinkBody): LinkResult
    renew(me: string, id: string, body: RenewBody): SignupRow
    resendMail(me: string, id: string): SignupRow
    remove(me: string, id: string): void
    getSettings(): SignupSettings
    putSettings(next: unknown): SignupSettings
  }
  /** Applies the clock rules (expiry, lease ends, erasing); every call above runs it first. True when anything changed. */
  sweep(): boolean
  /** A request as the admin list shows it (tests and the mock's snapshot). */
  toRow(r: SignupRecord): SignupRow
}

/**
 * The rules of docs/spec/auth/registration-plan.md 6.3 to 6.8 and password-reset-plan.md, over `data`, which it changes
 * in place. Every method is synchronous and throws SignupError; callers persist `data` after a call that changed it.
 */
export function createSignupEngine(data: SignupData, deps: EngineDeps): SignupEngine {
  const recs = () => data.requests

  function sweep(): boolean {
    const t = deps.now()
    let changed = false
    for (const r of recs()) {
      if (r.state === 'approving' && r.lease && r.lease.until <= t) {
        if (r.jellyfinUserId) {
          r.state = 'unfinished'
        } else {
          r.state = 'pending'
          r.lease = null
        }
        changed = true
      }
      if (r.state === 'pending' && r.createdAt + PENDING_MS <= t) {
        r.state = 'expired'
        r.closedAt = t
        changed = true
      }
      // An unused one-time password is gone after its 7 days; the owner can make a new link.
      if (r.oneTimePassword && r.oneTimeExpiresAt != null && r.oneTimeExpiresAt <= t) {
        r.oneTimePassword = null
        changed = true
      }
      if (FINAL_STATES.includes(r.state) && r.closedAt != null && r.closedAt + ERASE_AFTER_MS <= t && (r.username || r.note || r.email || r.deviceId)) {
        erasePersonal(r)
        changed = true
      }
    }
    return changed
  }

  function openForName(r: SignupRecord): number {
    if (r.kind !== 'reset' || !r.username) return 0
    return recs().filter((x) => x.kind === 'reset' && OPEN_STATES.includes(x.state) && x.username && sameName(x.username, r.username)).length
  }

  function toRow(r: SignupRecord): SignupRow {
    const expiresAt =
      r.state === 'pending' || r.state === 'approving' ? r.createdAt + PENDING_MS : r.state === 'approved' ? r.oneTimeExpiresAt : null
    return {
      id: r.id,
      kind: r.kind,
      state: r.state,
      createdAt: new Date(r.createdAt).toISOString(),
      expiresAt: iso(expiresAt),
      username: r.username,
      language: r.language,
      note: r.note,
      email: r.email == null ? null : deps.unseal(r.email),
      deviceId: r.deviceId,
      deviceName: r.deviceName,
      openForName: openForName(r),
      presetHint: r.kind === 'signup' ? [...(data.settings.presetsByLanguage[r.language] ?? [])] : [],
      lease: r.lease ? { by: r.lease.by, until: new Date(r.lease.until).toISOString() } : null,
      jellyfinUserId: r.jellyfinUserId,
      presets: [...r.presets],
      decidedAt: iso(r.decidedAt),
      decidedBy: r.decidedBy,
      doneAt: iso(r.doneAt),
      mailState: r.mailState,
      oneTimeExpiresAt: iso(r.oneTimeExpiresAt),
      linkAskedAt: iso(r.linkAskedAt ?? null),
      deliver: r.deliver ?? null,
      canNotify: !!r.email && deps.mailConfigured(),
    }
  }

  function byId(id: string): SignupRecord {
    return recs().find((r) => r.id === id) ?? fail('not_found', 'No such request')
  }

  function byTicket(ticket: unknown): SignupRecord {
    if (typeof ticket !== 'string' || ticket.length < 16 || ticket.length > 128) fail('not_found', 'No such request')
    const key = deps.ticketKey(ticket)
    return recs().find((r) => r.ticketKey === key) ?? fail('not_found', 'No such request')
  }

  const leaseByOther = (r: SignupRecord, me: string, t: number) => !!r.lease && r.lease.by !== me && r.lease.until > t
  const holdsLease = (r: SignupRecord, me: string, t: number) => !!r.lease && r.lease.by === me && r.lease.until > t

  function mail(r: SignupRecord, what: 'approved' | 'rejected') {
    r.mailState = r.email && deps.mailConfigured() ? deps.sendMail(r, what) : 'none'
  }

  const deviceIdOf = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, DEVICE_ID_MAX) || null : null)
  /** This browser's own pending request of `kind` for the same name (compared as Jellyfin does), if any. */
  const repeatOf = (kind: RequestKind, username: unknown, deviceId: string | null) =>
    deviceId && typeof username === 'string'
      ? recs().find((r) => r.kind === kind && r.state === 'pending' && r.deviceId === deviceId && sameName(r.username, username))
      : undefined
  /** A repeat replaces the earlier request in place: the newest words, a fresh ticket (the old one stops working). */
  const replace = (r: SignupRecord, t: number, fields: Partial<SignupRecord>) => {
    Object.assign(r, fields, { createdAt: t })
    return { ticket: newTicket(r) }
  }

  const waiting = (kind: RequestKind, except?: SignupRecord) =>
    recs().filter((r) => r !== except && r.kind === kind && (r.state === 'pending' || r.state === 'approving')).length

  /** The checks every public form shares: bot fields, timing, language, note. Answers the trimmed note. */
  function checkForm(body: { altcha?: unknown; elapsedMs?: unknown; language?: unknown; note?: unknown }, noteRequired: boolean): string {
    if (typeof body.altcha !== 'string' || !body.altcha) fail('bot_check_failed', 'Bot check missing')
    if (typeof body.elapsedMs !== 'number' || !(body.elapsedMs >= MIN_FILL_MS)) fail('bot_check_failed', 'Sent too quickly')
    if (typeof body.language !== 'string' || !data.settings.languages.includes(body.language)) fail('invalid', 'Language not offered')
    const note = typeof body.note === 'string' ? body.note.trim() : ''
    if ([...note].length > NOTE_MAX || (noteRequired && !note)) fail('invalid', 'Note missing or too long')
    return note
  }

  function newTicket(r: SignupRecord): string {
    const ticket = deps.randomToken(32)
    r.ticketKey = deps.ticketKey(ticket)
    return ticket
  }

  function close(r: SignupRecord, state: SignupState, t: number) {
    r.state = state
    r.closedAt = t
  }

  const engine: SignupEngine = {
    sweep,
    toRow,

    info: () => {
      sweep()
      const s = data.settings
      return { open: s.open, resetOpen: s.resetOpen, askEmail: s.askEmail, requireEmail: s.askEmail && s.requireEmail, requireNote: s.requireNote, languages: [...s.languages] }
    },

    submit: (body) => {
      sweep()
      const t = deps.now()
      const s = data.settings
      if (!s.open) fail('closed', 'Sign-ups are closed')
      // A filled honeypot gets the normal answer, so a bot learns nothing; nothing is stored.
      if (body.website) return { ticket: deps.randomToken(32) }
      const note = checkForm(body, s.requireNote)
      if (typeof body.username !== 'string' || !isValidUsername(body.username)) fail('invalid', 'Username not allowed')
      // The email field exists only while the owner has it switched on (owner, 2026-12-08: off for now).
      const email = s.askEmail && typeof body.email === 'string' ? body.email.trim().toLowerCase() || null : null
      if ((s.askEmail && s.requireEmail && !email) || (email && (email.length > 254 || !EMAIL_RE.test(email)))) fail('invalid', 'Email missing or malformed')
      const emailKey = email ? deps.emailKey(email) : null
      const username = body.username.normalize('NFC')
      const deviceId = deviceIdOf(body.deviceId)
      const repeat = repeatOf('signup', username, deviceId)
      if (repeat) return replace(repeat, t, { username, language: body.language, note, email: email ? deps.seal(email) : null, emailKey })
      // One pending request per email: a newer one replaces the older (no "already asked" answer to reveal it).
      const older = emailKey ? recs().find((r) => r.kind === 'signup' && r.state === 'pending' && r.emailKey === emailKey) : undefined
      if (waiting('signup', older) >= s.maxPending) fail('cap_reached', 'The waiting list is full')
      if (older) {
        close(older, 'withdrawn', t)
        erasePersonal(older)
        older.ticketKey = null
      }
      const r = blankRecord({ id: deps.randomId(), state: 'pending', createdAt: t, username, language: body.language, note, deviceId })
      if (email) {
        r.email = deps.seal(email)
        r.emailKey = emailKey
      }
      const ticket = newTicket(r)
      recs().push(r)
      return { ticket }
    },

    requestReset: (body) => {
      sweep()
      const t = deps.now()
      const s = data.settings
      if (!s.resetOpen) fail('closed', 'Password resets are closed')
      if (body.website) return { ticket: deps.randomToken(32) }
      // How to reach the person is what the owner needs to check it is really them: always required.
      const note = checkForm(body, true)
      if (typeof body.username !== 'string' || !isValidResetName(body.username)) fail('invalid', 'Username not allowed')
      const deviceId = deviceIdOf(body.deviceId)
      const deviceName = typeof body.deviceName === 'string' ? body.deviceName.replace(/\s+/g, ' ').trim().slice(0, DEVICE_NAME_MAX) || null : null
      const repeat = repeatOf('reset', body.username, deviceId)
      if (repeat) return replace(repeat, t, { username: body.username.normalize('NFC').trim(), language: body.language, note, deviceName })
      if (waiting('reset') >= s.maxPendingResets) fail('cap_reached', 'The waiting list is full')
      // The answer is the same whether the name exists in Jellyfin or not: this server cannot see Jellyfin's users.
      const r = blankRecord({ id: deps.randomId(), kind: 'reset', state: 'pending', createdAt: t, username: body.username.normalize('NFC').trim(), language: body.language, note, deviceId, deviceName })
      const ticket = newTicket(r)
      recs().push(r)
      return { ticket }
    },

    wouldReplace: (kind, body) => !!repeatOf(kind, body.username, deviceIdOf(body.deviceId)),

    status: (ticket) => {
      sweep()
      const t = deps.now()
      const r = byTicket(ticket)
      const state: PublicSignupState = r.state === 'approving' || r.state === 'unfinished' ? 'pending' : r.state
      const linkExpired = r.state === 'approved' && (!r.oneTimePassword || !r.oneTimeExpiresAt || r.oneTimeExpiresAt <= t)
      return {
        kind: r.kind,
        state,
        username: state === 'approved' || state === 'done' ? r.username : null,
        linkExpired,
        linkAsked: linkExpired && r.linkAskedAt != null,
      }
    },

    claim: (ticket) => {
      sweep()
      const t = deps.now()
      const r = byTicket(ticket)
      if (r.state !== 'approved') fail('wrong_state', 'Not approved, or already finished')
      if (!r.oneTimePassword || !r.oneTimeExpiresAt || r.oneTimeExpiresAt <= t) fail('wrong_state', 'This link has expired: ask for a new one')
      return { username: r.username, oneTimePassword: deps.unseal(r.oneTimePassword) }
    },

    done: (ticket) => {
      sweep()
      const t = deps.now()
      const r = byTicket(ticket)
      if (r.state === 'done') return
      if (r.state !== 'approved') fail('wrong_state', 'Not approved')
      close(r, 'done', t)
      r.doneAt = t
      r.oneTimePassword = null
      r.oneTimeExpiresAt = null
    },

    askNewLink: (ticket) => {
      sweep()
      const t = deps.now()
      const r = byTicket(ticket)
      const expired = r.state === 'approved' && (!r.oneTimePassword || !r.oneTimeExpiresAt || r.oneTimeExpiresAt <= t)
      if (!expired) fail('wrong_state', 'The link still works, or the request is not approved')
      r.linkAskedAt ??= t
    },

    withdraw: (ticket) => {
      sweep()
      const t = deps.now()
      const r = byTicket(ticket)
      if (r.state === 'withdrawn') return
      const free = r.state === 'pending' || (r.state === 'approving' && !r.jellyfinUserId)
      if (!free) fail('wrong_state', 'Too late to withdraw')
      close(r, 'withdrawn', t)
      erasePersonal(r)
      r.lease = null
    },

    admin: {
      count: () => {
        sweep()
        return {
          pending: waiting('signup') + waiting('reset'),
          unfinished: recs().filter((r) => r.state === 'unfinished').length,
          approvedWaiting: recs().filter((r) => r.state === 'approved').length,
          resetsPending: waiting('reset'),
        }
      },

      list: (states) => {
        sweep()
        return recs()
          .filter((r) => !states?.length || states.includes(r.state))
          .sort((a, b) => b.createdAt - a.createdAt)
          .map(toRow)
      },

      begin: (me, id, body) => {
        sweep()
        const t = deps.now()
        const r = byId(id)
        const name = typeof body?.username === 'string' ? body.username.normalize('NFC') : ''
        if (r.kind === 'reset') {
          // A reset is for the account the person named; the panel resolves it, nothing is renamed.
          if (!sameName(name, r.username)) fail('invalid', 'A reset keeps the name it was asked for')
        } else if (!isValidUsername(name)) {
          fail('invalid', 'Username not allowed')
        }
        if (r.state === 'approving' && leaseByOther(r, me, t)) fail('lease_taken', 'Another administrator is approving this request')
        if (r.state !== 'pending' && r.state !== 'approving' && r.state !== 'unfinished') fail('wrong_state', `Request is ${r.state}`)
        // Once the Jellyfin account exists its name is fixed here; renaming is a Jellyfin change.
        if (r.kind === 'signup' && r.jellyfinUserId && name !== r.username) fail('wrong_state', 'The account already exists under its first name')
        r.state = 'approving'
        if (r.kind === 'signup') r.username = name
        r.lease = { by: me, until: t + LEASE_MS }
        return toRow(r)
      },

      progress: (me, id, body) => {
        sweep()
        const t = deps.now()
        const r = byId(id)
        const uid = typeof body?.jellyfinUserId === 'string' ? body.jellyfinUserId.trim() : ''
        if (!uid || uid.length > 64) fail('invalid', 'jellyfinUserId missing')
        if (r.jellyfinUserId === uid && r.state !== 'approving') return toRow(r)
        if (r.state !== 'approving') fail('wrong_state', `Request is ${r.state}`)
        if (!holdsLease(r, me, t)) fail('lease_taken', 'Another administrator is approving this request')
        if (r.jellyfinUserId && r.jellyfinUserId !== uid) fail('wrong_state', 'A different account was recorded')
        r.jellyfinUserId = uid
        r.lease = { by: me, until: t + LEASE_MS }
        return toRow(r)
      },

      approve: (me, id, body) => {
        sweep()
        const t = deps.now()
        const r = byId(id)
        const uid = typeof body?.jellyfinUserId === 'string' ? body.jellyfinUserId.trim() : ''
        const otp = body?.oneTimePassword
        if (!uid || typeof otp !== 'string' || otp.length < ONE_TIME_MIN || otp.length > 256 || !Array.isArray(body.presets) || !body.presets.every((p) => typeof p === 'string')) {
          fail('invalid', 'Incomplete approval')
        }
        const deliver: Deliver = body.deliver === undefined ? 'device' : body.deliver
        if (deliver !== 'device' && deliver !== 'link') fail('invalid', 'deliver is device or link')
        if (r.state === 'approved' || r.state === 'done') {
          if (r.jellyfinUserId === uid) return toRow(r)
          fail('wrong_state', 'Already approved with another account')
        }
        if (r.state !== 'approving') fail('wrong_state', `Request is ${r.state}: begin first`)
        if (!holdsLease(r, me, t)) fail('lease_taken', 'Another administrator is approving this request')
        if (r.jellyfinUserId && r.jellyfinUserId !== uid) fail('wrong_state', 'A different account was recorded')
        r.state = 'approved'
        r.jellyfinUserId = uid
        r.presets = r.kind === 'signup' ? [...body.presets] : []
        r.decidedAt = t
        r.decidedBy = me
        r.lease = null
        r.oneTimePassword = deps.seal(otp)
        r.oneTimeExpiresAt = t + ONE_TIME_MS
        r.deliver = deliver
        // F3: the device that asked never receives the password; the owner's link (a new ticket) is the only way in
        if (deliver === 'link') r.ticketKey = null
        mail(r, 'approved')
        return toRow(r)
      },

      abandon: (me, id) => {
        sweep()
        const t = deps.now()
        const r = byId(id)
        if (r.state === 'pending') return toRow(r)
        if (r.state === 'approving' && !holdsLease(r, me, t)) fail('lease_taken', 'Another administrator is approving this request')
        if (r.state !== 'approving' && r.state !== 'unfinished') fail('wrong_state', `Request is ${r.state}`)
        // The server never touches Jellyfin: for a sign-up the panel deletes the half-made account first; a reset's
        // account is the person's own and is never deleted.
        r.state = 'pending'
        r.lease = null
        r.jellyfinUserId = null
        return toRow(r)
      },

      reject: (me, id, body) => {
        sweep()
        const t = deps.now()
        const r = byId(id)
        if (r.state === 'rejected') return toRow(r)
        if (r.state === 'approving' && !holdsLease(r, me, t)) fail('lease_taken', 'Another administrator is approving this request')
        // A request with a Jellyfin account recorded must be abandoned first.
        const free = r.state === 'pending' || (r.state === 'approving' && !r.jellyfinUserId)
        if (!free) fail('wrong_state', `Request is ${r.state}`)
        close(r, 'rejected', t)
        r.decidedAt = t
        r.decidedBy = me
        r.lease = null
        if (body?.notify === true) mail(r, 'rejected')
        else r.mailState = 'none'
        return toRow(r)
      },

      link: (_me, id, body) => {
        sweep()
        const t = deps.now()
        const r = byId(id)
        if (r.state !== 'approved') fail('wrong_state', `Request is ${r.state}`)
        const otp = body?.oneTimePassword
        if (otp !== undefined) {
          if (typeof otp !== 'string' || otp.length < ONE_TIME_MIN || otp.length > 256) fail('invalid', 'One-time password too short')
          r.oneTimePassword = deps.seal(otp)
          r.oneTimeExpiresAt = t + ONE_TIME_MS
        } else if (!r.oneTimePassword || !r.oneTimeExpiresAt || r.oneTimeExpiresAt <= t) {
          fail('invalid', 'The one-time password has expired: send a new one with the link')
        }
        const ticket = newTicket(r)
        r.linkAskedAt = null
        return { url: `${deps.publicUrl().replace(/\/+$/, '')}/signup/finish#t=${ticket}`, oneTimeExpiresAt: new Date(r.oneTimeExpiresAt ?? t).toISOString() }
      },

      renew: (_me, id, body) => {
        sweep()
        const t = deps.now()
        const r = byId(id)
        if (r.state !== 'approved') fail('wrong_state', `Request is ${r.state}`)
        // renew keeps the asking device's ticket: never for an approval handed over by link (F3), nor without a ticket
        if (r.deliver === 'link' || !r.ticketKey) fail('wrong_state', 'No device to finish on: make a set-up link instead')
        const otp = body?.oneTimePassword
        if (typeof otp !== 'string' || otp.length < ONE_TIME_MIN || otp.length > 256) fail('invalid', 'One-time password too short')
        r.oneTimePassword = deps.seal(otp)
        r.oneTimeExpiresAt = t + ONE_TIME_MS
        r.linkAskedAt = null
        return toRow(r)
      },

      resendMail: (_me, id) => {
        sweep()
        const r = byId(id)
        if ((r.state !== 'approved' && r.state !== 'rejected') || !r.email || !deps.mailConfigured()) fail('wrong_state', 'Nothing to send')
        mail(r, r.state === 'approved' ? 'approved' : 'rejected')
        if (r.mailState === 'failed') fail('mail_failed', 'The mail server refused the message')
        return toRow(r)
      },

      remove: (_me, id) => {
        sweep()
        const r = byId(id)
        data.requests = recs().filter((x) => x !== r)
      },

      getSettings: () => copySettings(data.settings),

      putSettings: (next) => {
        if (!validSettings(next)) fail('invalid', 'Settings out of range')
        if (next.version !== data.settings.version) fail('stale', 'Settings changed meanwhile: reload them')
        data.settings = { ...copySettings(next), version: data.settings.version + 1 }
        return copySettings(data.settings)
      },
    },
  }
  return engine
}
