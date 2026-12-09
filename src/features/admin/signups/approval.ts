// What Approve, Finish, Remove and Copy set-up link do for a sign-up request: the Jellyfin account made with the owner's own token, its policy set to exactly the ticked libraries and checked, the account deleted again when that fails (docs/spec/auth/registration-plan.md 6.5).
import type { UserPolicy } from '@jellyfin/sdk/lib/generated-client/models'
import { isSignupError, type LinkResult, type SignupAdminApi, type SignupRow } from '../../../api/signup'
import { normaliseId } from '../overview/statsModel'

/** What the owner ticked in the Approve dialog. Nothing is ticked at the start (owner, 2026-12-08). */
export interface ApprovalChoices {
  libraryIds: string[]
  downloads: boolean
  liveTv: boolean
  /** 0 = no limit. */
  maxSessions: number
  /** Wrong passwords before the account locks; -1 = never (owner, O-95). Missing: never. */
  lockoutAfter?: number
}

/**
 * Fixed values nothing can override: never an administrator, hidden from the sign-in page's circles (until the owner
 * decides otherwise, `hidden-users-plan.md`), no deleting, no managing, no remote control of other people's screens.
 */
export const SAFE_POLICY = {
  IsAdministrator: false,
  IsDisabled: false,
  IsHidden: true,
  EnableContentDeletion: false,
  EnableContentDeletionFromFolders: [] as string[],
  EnableRemoteControlOfOtherUsers: false,
  EnableLiveTvManagement: false,
  EnableCollectionManagement: false,
  EnableSubtitleManagement: false,
  EnableLyricManagement: false,
} satisfies Partial<UserPolicy>

/** The whole policy to save: Jellyfin's own (fresh read) → the owner's choices → the fixed safety values. */
export function buildPolicy(base: UserPolicy, c: ApprovalChoices): UserPolicy {
  return {
    ...base,
    EnableAllFolders: false,
    EnabledFolders: [...c.libraryIds],
    EnableContentDownloading: c.downloads,
    EnableLiveTvAccess: c.liveTv,
    MaxActiveSessions: c.maxSessions,
    LoginAttemptsBeforeLockout: c.lockoutAfter ?? -1,
    ...SAFE_POLICY,
  }
}

const sameIds = (a: readonly string[] | null | undefined, b: readonly string[] | null | undefined) => {
  const x = new Set((a ?? []).map((id) => normaliseId(id) ?? id))
  const y = new Set((b ?? []).map((id) => normaliseId(id) ?? id))
  return x.size === y.size && [...x].every((id) => y.has(id))
}

const CHECKED = [
  'EnableAllFolders',
  'IsAdministrator',
  'IsDisabled',
  'IsHidden',
  'EnableContentDownloading',
  'EnableLiveTvAccess',
  'MaxActiveSessions',
  'EnableContentDeletion',
  'EnableRemoteControlOfOtherUsers',
  'EnableLiveTvManagement',
] as const satisfies readonly (keyof UserPolicy)[]

/** The fields where the saved policy differs from the one sent (empty: it holds exactly what was asked). */
export function policyMismatch(saved: UserPolicy | null | undefined, sent: UserPolicy): string[] {
  if (!saved) return ['Policy']
  const out: string[] = CHECKED.filter((k) => (saved[k] ?? null) !== (sent[k] ?? null))
  if (!sameIds(saved.EnabledFolders, sent.EnabledFolders)) out.push('EnabledFolders')
  if (!sameIds(saved.EnableContentDeletionFromFolders, sent.EnableContentDeletionFromFolders)) out.push('EnableContentDeletionFromFolders')
  return out
}

/** A one-time password made in this browser: 24 random bytes, base64url (32 characters). */
export function oneTimePassword(): string {
  const b = new Uint8Array(24)
  globalThis.crypto.getRandomValues(b)
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** The Jellyfin calls approval needs, made with the owner's token (tests pass fakes). */
export interface JellyfinAccounts {
  create(name: string, password: string): Promise<string>
  setPassword(userId: string, password: string): Promise<void>
  getPolicy(userId: string): Promise<UserPolicy | null>
  setPolicy(userId: string, policy: UserPolicy): Promise<void>
  /** 'gone' when the account did not exist (any more). */
  remove(userId: string): Promise<'removed' | 'gone'>
  /**
   * Enables a disabled account from a fresh read of its policy: IsDisabled false and InvalidLoginAttemptCount 0 (a
   * policy write copies the count from the body, UserManager.cs:829). False when it was not disabled.
   */
  unlock(userId: string): Promise<boolean>
}

export interface ApprovalDeps {
  signup: Pick<SignupAdminApi, 'begin' | 'progress' | 'approve' | 'abandon' | 'link' | 'renew'>
  jellyfin: JellyfinAccounts
  makePassword?: () => string
}

export type ApprovalStep = 'begin' | 'create' | 'record' | 'policy' | 'verify' | 'approve'

/**
 * Where a failed approval stopped, and what happened to the account: `removed` (deleted, the request waits again),
 * `left` (it exists and could not be deleted: the request shows as unfinished, Remove deletes it), `safe` (it exists
 * with the right policy; Finish completes it), `none` (no account was made).
 */
export class ApprovalError extends Error {
  readonly step: ApprovalStep
  readonly account: 'removed' | 'left' | 'safe' | 'none'
  readonly cause: unknown
  constructor(step: ApprovalStep, account: ApprovalError['account'], cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause))
    this.name = 'ApprovalError'
    this.step = step
    this.account = account
    this.cause = cause
  }
}

/**
 * Approve (or finish an unfinished approval of) `row` as `username` with `choices`. The account's one-time password
 * is known only to this browser until `approve` hands it to our server, so the moment after the create call, when
 * Jellyfin still gives the account every library, is not reachable by anyone else.
 */
export async function runApproval(deps: ApprovalDeps, row: SignupRow, username: string, choices: ApprovalChoices, onStep?: (s: ApprovalStep) => void): Promise<SignupRow> {
  const { signup, jellyfin } = deps
  const password = (deps.makePassword ?? oneTimePassword)()
  const step = (s: ApprovalStep) => onStep?.(s)

  step('begin')
  let current: SignupRow
  try {
    current = await signup.begin(row.id, { username })
  } catch (e) {
    throw new ApprovalError('begin', 'none', e)
  }

  // Delete the account and put the request back; `left` when Jellyfin refused the delete.
  const undo = async (userId: string): Promise<'removed' | 'left'> => {
    try {
      await jellyfin.remove(userId)
    } catch {
      return 'left'
    }
    await signup.abandon(row.id).catch(() => undefined)
    return 'removed'
  }

  let userId: string
  step('create')
  if (current.jellyfinUserId) {
    userId = current.jellyfinUserId
    try {
      await jellyfin.setPassword(userId, password)
    } catch (e) {
      throw new ApprovalError('create', 'left', e)
    }
  } else {
    try {
      userId = await jellyfin.create(username, password)
    } catch (e) {
      await signup.abandon(row.id).catch(() => undefined)
      throw new ApprovalError('create', 'none', e)
    }
    step('record')
    try {
      await signup.progress(row.id, { jellyfinUserId: userId })
    } catch (e) {
      throw new ApprovalError('record', await undo(userId), e)
    }
  }

  step('policy')
  let sent: UserPolicy
  try {
    const base = await jellyfin.getPolicy(userId)
    if (!base) throw new Error('No policy')
    sent = buildPolicy(base, choices)
    await jellyfin.setPolicy(userId, sent)
  } catch (e) {
    throw new ApprovalError('policy', await undo(userId), e)
  }

  step('verify')
  try {
    const diff = policyMismatch(await jellyfin.getPolicy(userId), sent)
    if (diff.length) throw new Error(`Saved policy differs: ${diff.join(', ')}`)
  } catch (e) {
    throw new ApprovalError('verify', await undo(userId), e)
  }

  step('approve')
  try {
    return await signup.approve(row.id, { jellyfinUserId: userId, oneTimePassword: password, presets: [] })
  } catch (e) {
    throw new ApprovalError('approve', 'safe', e)
  }
}

/**
 * "Remove" on an unfinished approval: for a sign-up, delete the half-made account (already gone is fine); a reset's
 * account belongs to the person and is never deleted (its password may already be the new one-time password).
 * Then the request waits again.
 */
export async function removeUnfinished(deps: ApprovalDeps, row: SignupRow): Promise<SignupRow> {
  if (row.jellyfinUserId && !isReset(row)) await deps.jellyfin.remove(row.jellyfinUserId)
  return deps.signup.abandon(row.id)
}

export const isReset = (row: SignupRow): boolean => row.kind === 'reset'

export type ResetStep = 'begin' | 'record' | 'password' | 'unlock' | 'approve'

/** Where a failed reset stopped: `untouched` (the old password still works, the request waits again) or `changed` (a new password is set; Finish completes it). */
export class ResetError extends Error {
  readonly step: ResetStep
  readonly account: 'untouched' | 'changed'
  readonly cause: unknown
  constructor(step: ResetStep, account: ResetError['account'], cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause))
    this.name = 'ResetError'
    this.step = step
    this.account = account
    this.cause = cause
  }
}

/**
 * Approve a password reset for the existing account `userId` (resolved by name in the admin panel; never an
 * administrator): set a one-time password made in this browser (never Jellyfin's "reset to empty"), enable the
 * account when `opts.enable` (a lockout by wrong passwords always; an account an administrator disabled only when the
 * owner ticks it), then hand the password to our server.
 * Jellyfin signs the person out on every device when the password changes.
 */
/** Where an approved reset goes: to the device that asked, or as a link the owner sends (F3). */
export type ResetDelivery = 'device' | 'link'

export async function runReset(
  deps: ApprovalDeps,
  row: SignupRow,
  userId: string,
  opts: { enable: boolean; deliver?: ResetDelivery },
  onStep?: (s: ResetStep) => void,
): Promise<SignupRow> {
  const { signup, jellyfin } = deps
  const password = (deps.makePassword ?? oneTimePassword)()
  const step = (s: ResetStep) => onStep?.(s)

  step('begin')
  try {
    await signup.begin(row.id, { username: row.username })
  } catch (e) {
    throw new ResetError('begin', 'untouched', e)
  }
  step('record')
  try {
    await signup.progress(row.id, { jellyfinUserId: userId })
  } catch (e) {
    await signup.abandon(row.id).catch(() => undefined)
    throw new ResetError('record', 'untouched', e)
  }
  step('password')
  try {
    await jellyfin.setPassword(userId, password)
  } catch (e) {
    await signup.abandon(row.id).catch(() => undefined)
    throw new ResetError('password', 'untouched', e)
  }
  // Jellyfin checks "disabled" before the password (UserManager.cs:585): this must come before approve
  if (opts.enable) {
    step('unlock')
    try {
      await jellyfin.unlock(userId)
    } catch (e) {
      throw new ResetError('unlock', 'changed', e)
    }
  }
  step('approve')
  try {
    // 'link' (security fix F3): the asking device was never used with this account, so its ticket is retired and the
    // owner sends a new link through their own channel
    return await signup.approve(row.id, { jellyfinUserId: userId, oneTimePassword: password, presets: [], deliver: opts.deliver ?? 'device' })
  } catch (e) {
    throw new ResetError('approve', 'changed', e)
  }
}

/**
 * "Send new link" after the person found their link expired and asked again (board AN-Link-Expired): a fresh one-time
 * password set as administrator, handed to our server on the same ticket, so the device that asked finishes by itself.
 */
export async function renewLink(deps: ApprovalDeps, row: SignupRow): Promise<SignupRow> {
  if (!row.jellyfinUserId) throw new Error('No account recorded')
  const password = (deps.makePassword ?? oneTimePassword)()
  await deps.jellyfin.setPassword(row.jellyfinUserId, password)
  return deps.signup.renew(row.id, { oneTimePassword: password })
}

/**
 * "Copy set-up link": a new ticket (the old link stops working). When the one-time password has expired, a fresh one is
 * first set on the account as administrator and handed over with the request.
 */
export async function makeSetupLink(deps: ApprovalDeps, row: SignupRow, now: number): Promise<LinkResult> {
  const expired = !row.oneTimeExpiresAt || Date.parse(row.oneTimeExpiresAt) <= now
  if (!expired) {
    try {
      return await deps.signup.link(row.id, {})
    } catch (e) {
      if (!isSignupError(e, 'invalid')) throw e
    }
  }
  if (!row.jellyfinUserId) throw new Error('No account recorded')
  const password = (deps.makePassword ?? oneTimePassword)()
  await deps.jellyfin.setPassword(row.jellyfinUserId, password)
  return deps.signup.link(row.id, { oneTimePassword: password })
}
