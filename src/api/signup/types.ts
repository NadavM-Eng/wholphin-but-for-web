// The contract of the sign-up API (/wh-api/signup): states, rows, settings, bodies and error codes shared by the client, the mock and the server.
// Source of truth: docs/spec/auth/registration-plan.md 6.8 and password-reset-plan.md. server/ imports this file too, so it imports nothing.

/** Every state a request can be in. `unfinished` is an approval whose lease ran out after the Jellyfin account was created. */
export const SIGNUP_STATES = ['pending', 'approving', 'unfinished', 'approved', 'done', 'rejected', 'withdrawn', 'expired'] as const
export type SignupState = (typeof SIGNUP_STATES)[number]

/** `signup`: a new account; `reset`: a new password for an existing account. Both share one list, one lease and one finish step. */
export type RequestKind = 'signup' | 'reset'

/** What the person's own page may learn: an approval in progress still reads as pending. */
export type PublicSignupState = 'pending' | 'approved' | 'done' | 'rejected' | 'withdrawn' | 'expired'

/** Error codes the server answers with, as `{ code, message }`. */
export const SIGNUP_ERROR_CODES = [
  'not_found',
  'wrong_state',
  'lease_taken',
  'closed',
  'cap_reached',
  'mail_failed',
  'stale',
  'invalid',
  'bot_check_failed',
  'rate_limited',
  'unauthorized',
  'forbidden',
  'cross_origin',
  'too_large',
  'unavailable',
] as const
export type SignupErrorCode = (typeof SIGNUP_ERROR_CODES)[number]

/** HTTP status of each error code (the server and the mock answer the same). */
export const SIGNUP_ERROR_STATUS: Record<SignupErrorCode, number> = {
  not_found: 404,
  wrong_state: 409,
  lease_taken: 409,
  closed: 409,
  cap_reached: 409,
  mail_failed: 502,
  stale: 412,
  invalid: 400,
  bot_check_failed: 400,
  rate_limited: 429,
  unauthorized: 401,
  forbidden: 403,
  cross_origin: 403,
  too_large: 413,
  /** Jellyfin could not be asked who the administrator is. */
  unavailable: 503,
}

export interface SignupErrorBody {
  code: SignupErrorCode
  message: string
}

export type MailState = 'none' | 'queued' | 'sent' | 'failed'

/** An administrator's hold on a request while the admin panel creates the account. Times are ISO strings. */
export interface SignupLease {
  /** Jellyfin user id of the administrator. */
  by: string
  until: string
}

/** One request as the admin panel lists it. Times are ISO strings; personal fields are empty once erased. */
export interface SignupRow {
  id: string
  kind: RequestKind
  state: SignupState
  createdAt: string
  /** Pending and approving: when the request expires. Approved: when the set-up link stops working. Otherwise null. */
  expiresAt: string | null
  username: string
  /** BCP 47 tag chosen on the form ("he", "en"). */
  language: string
  note: string
  email: string | null
  /** Reset requests: what the asking browser says about itself (its wholphin device id and a name). Not verifiable. */
  deviceId: string | null
  deviceName: string | null
  /** Reset requests: open resets for the same name (pending, approving, unfinished, approved), this one included. 0 for sign-ups. */
  openForName: number
  /** Preset ids the settings suggest for this language (`presetsByLanguage`); empty for resets. */
  presetHint: string[]
  lease: SignupLease | null
  /** Recorded as soon as POST /Users/New returned, so a half-made account is never lost. */
  jellyfinUserId: string | null
  /** Preset ids applied at approval. */
  presets: string[]
  decidedAt: string | null
  /** Jellyfin user id of the administrator who approved or rejected. */
  decidedBy: string | null
  doneAt: string | null
  mailState: MailState
  oneTimeExpiresAt: string | null
  /** The person found the set-up link expired and asked for a new one (renew answers it); null otherwise. */
  linkAskedAt: string | null
  /** How the approval was handed over (ApproveBody.deliver); null before approval. */
  deliver: Deliver | null
  /** True when the request has an email and mail is configured on the server. */
  canNotify: boolean
}

/** For the badge: totals of both kinds. `pending` counts requests nobody finished deciding (pending and approving). */
export interface SignupCount {
  pending: number
  unfinished: number
  approvedWaiting: number
  /** The resets among `pending`. */
  resetsPending: number
}

export type NotifyMode = 'off' | 'each' | 'daily'

/** One object for GET and PUT. A PUT whose `version` is not the current one is refused with `stale` (412). */
export interface SignupSettings {
  version: number
  /** The sign-up form is open (owner: closed until opened in the admin panel). */
  open: boolean
  /** "Forgot password?" requests are taken (closed until opened, like sign-ups). */
  resetOpen: boolean
  maxPending: number
  /** A separate cap, so a flood of sign-ups cannot block resets. */
  maxPendingResets: number
  /** The form shows an email field (owner, 2026-12-08: built, switched off). */
  askEmail: boolean
  /** Only with `askEmail`. */
  requireEmail: boolean
  requireNote: boolean
  /**
   * Wrong passwords before Jellyfin disables a new account (written as LoginAttemptsBeforeLockout at approval and by
   * Add user): -1 = never (owner, O-95: the default), 1 to 1000 = that many. 0 is refused: Jellyfin turns 0 into 3
   * (UserManager.cs:815-830).
   */
  lockoutAfter: number
  languages: string[]
  /** Language tag -> preset ids preselected at approval (unused until presets exist). Nothing else is pre-ticked. */
  presetsByLanguage: Record<string, string[]>
  /** Messages to the owner about new requests; email modes need mail configured on the server. */
  notify: { mode: NotifyMode; hour: number; to: string | null }
}

/** What the public form needs before it is shown. */
export interface SignupInfo {
  open: boolean
  resetOpen: boolean
  askEmail: boolean
  requireEmail: boolean
  requireNote: boolean
  languages: string[]
}

/** An ALTCHA (v2, altcha-lib) proof-of-work challenge, passed to its solver as is. */
export interface SignupChallenge {
  parameters: {
    algorithm: string
    nonce: string
    salt: string
    cost: number
    keyLength: number
    keyPrefix: string
    keySignature?: string
    expiresAt?: number
  }
  signature?: string
}

export interface SignupSubmitBody {
  username: string
  language: string
  note: string
  /** Ignored while the settings' `askEmail` is off. */
  email: string | null
  /** The solved challenge: base64 of the JSON `{ challenge, solution }` (ALTCHA's payload). */
  altcha: string
  /** The honeypot field: always empty for people. */
  website: string
  /** Milliseconds from showing the form to sending it. */
  elapsedMs: number
  /** This browser's device id: a repeat for the same name replaces its own pending request (owner). */
  deviceId?: string | null
}

/** "Forgot password?": the name of the account, how to reach the person, and what the asking browser says about itself. */
export interface ResetSubmitBody {
  username: string
  language: string
  /** How the owner can reach the person; required. */
  note: string
  deviceId: string | null
  deviceName: string | null
  altcha: string
  website: string
  elapsedMs: number
}

export interface SignupStatus {
  kind: RequestKind
  state: PublicSignupState
  /** The final username, once approved. */
  username: string | null
  /** Approved, but the one-time password is gone (7 days passed): the page offers "Ask for a new one". */
  linkExpired: boolean
  /** The person asked for a new link and the owner has not answered yet. */
  linkAsked: boolean
}

export interface SignupClaim {
  username: string
  oneTimePassword: string
}

export interface BeginBody {
  username: string
}
export interface ProgressBody {
  jellyfinUserId: string
}
/**
 * Where the approved person finishes (security review F3, owner 2026-12-08): 'device' = the device that asked, with
 * its ticket; 'link' = the asking device's ticket stops working and the owner sends a set-up link through their own
 * channel (a reset from a device the account never used). Missing = 'device'.
 */
export type Deliver = 'device' | 'link'

export interface ApproveBody {
  jellyfinUserId: string
  oneTimePassword: string
  presets: string[]
  deliver?: Deliver
}
export interface RejectBody {
  notify: boolean
}
export interface LinkBody {
  /** Required when the previous one-time password has expired. */
  oneTimePassword?: string
}
/** A fresh one-time password for the same ticket: the device that asked for a new link can finish (AN-Link-Expired). */
export interface RenewBody {
  oneTimePassword: string
}
export interface LinkResult {
  /** The full set-up address; the ticket is in its #fragment. Shown once. */
  url: string
  oneTimeExpiresAt: string
}

/** Everything the app can ask of the sign-up API. The HTTP client and the mock both implement it. */
export interface SignupApi {
  info(): Promise<SignupInfo>
  challenge(): Promise<SignupChallenge>
  submit(body: SignupSubmitBody): Promise<{ ticket: string }>
  /** The same answer whether the account exists or not. */
  requestReset(body: ResetSubmitBody): Promise<{ ticket: string }>
  status(ticket: string): Promise<SignupStatus>
  claim(ticket: string): Promise<SignupClaim>
  done(ticket: string): Promise<void>
  withdraw(ticket: string): Promise<void>
  /** The link expired: ask the owner for a new one. Idempotent. */
  askNewLink(ticket: string): Promise<void>
  /**
   * The live channel for this request (POST /events): `onChange` when its public status changed (ask `status` again),
   * `onStatus` when the stream goes up or down. Follows until `signal` aborts; stops for good when the server no
   * longer knows the ticket. Closed while the tab is hidden.
   */
  events(ticket: string, onChange: () => void, signal: AbortSignal, onStatus?: (up: boolean) => void): Promise<void>
  admin: SignupAdminApi
}

/** The administrator routes; every call carries the admin panel's Jellyfin authorization. */
export interface SignupAdminApi {
  count(): Promise<SignupCount>
  list(states?: readonly SignupState[]): Promise<SignupRow[]>
  begin(id: string, body: BeginBody): Promise<SignupRow>
  progress(id: string, body: ProgressBody): Promise<SignupRow>
  approve(id: string, body: ApproveBody): Promise<SignupRow>
  abandon(id: string): Promise<SignupRow>
  reject(id: string, body: RejectBody): Promise<SignupRow>
  link(id: string, body: LinkBody): Promise<LinkResult>
  /** Approved requests: a new one-time password on the same ticket (the asking device finishes; no link to send). */
  renew(id: string, body: RenewBody): Promise<SignupRow>
  resendMail(id: string): Promise<SignupRow>
  remove(id: string): Promise<void>
  getSettings(): Promise<SignupSettings>
  putSettings(settings: SignupSettings): Promise<SignupSettings>
  /**
   * The admin panel's live channel (GET /admin/events): `onChange` with the data's revision whenever rows or settings
   * changed (refetch the lists), and once at every (re)connect; `onStatus` when the stream goes up or down. Follows,
   * reconnecting with backoff, until `signal` aborts. Closed while the tab is hidden.
   */
  events(onChange: (rev: number) => void, signal: AbortSignal, onStatus?: (up: boolean) => void): Promise<void>
}

/** Lease length in milliseconds (renewed by every call of its holder). */
export const LEASE_MS = 2 * 60_000
/** A pending request expires after this long. */
export const PENDING_MS = 30 * 24 * 60 * 60_000
/** A one-time password stays valid this long after approval or a new link (both kinds: owner, 2026-12-08). */
export const ONE_TIME_MS = 7 * 24 * 60 * 60_000
/** Personal fields (name, note, email, device) are erased this long after a request was finished, rejected, withdrawn or expired. */
export const ERASE_AFTER_MS = 30 * 24 * 60 * 60_000
export const DEVICE_ID_MAX = 128
export const DEVICE_NAME_MAX = 64
/**
 * Username rule: Jellyfin's `^(?!\s)[\w\ \-'._@+]+(?<!\s)$` (UserManager.cs), where .NET's `\w` is letters, non-spacing
 * marks, decimal digits and connector punctuation; plus our 2 to 32 characters and no double spaces.
 */
export const USERNAME_RE = /^(?!\s)[\p{L}\p{Mn}\p{Nd}\p{Pc} \-'.@+]+(?<!\s)$/u
export const USERNAME_MIN = 2
export const USERNAME_MAX = 32
export const NOTE_MAX = 300
/** The form must stay open at least this long; quicker sends are treated as bots. */
export const MIN_FILL_MS = 3000

/** True when a username passes the rule the server applies. */
export function isValidUsername(name: string): boolean {
  const n = name.normalize('NFC')
  const len = [...n].length
  return len >= USERNAME_MIN && len <= USERNAME_MAX && !n.includes('  ') && USERNAME_RE.test(n)
}

/** A reset names an account that already exists, whatever rule made it: only Jellyfin's own character rule, up to 64 characters. */
export function isValidResetName(name: string): boolean {
  const n = name.normalize('NFC').trim()
  const len = [...n].length
  return len >= 1 && len <= 64 && USERNAME_RE.test(n)
}

/** Two account names as Jellyfin compares them: case-insensitive (NFC, then upper case). */
export function sameName(a: string, b: string): boolean {
  return a.normalize('NFC').trim().toUpperCase() === b.normalize('NFC').trim().toUpperCase()
}
