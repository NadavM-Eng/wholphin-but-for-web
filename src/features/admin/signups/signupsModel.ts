// Pure helpers of the "Waiting for approval" panel: which group and actions a request gets, how long it waited, its language in that language, and the name clash check.
import type { SignupRow } from '../../../api/signup'
import { normaliseId } from '../overview/statsModel'

/**
 * What a row offers. `waiting`: Reject and Approve. `busy`: another administrator holds it (no actions).
 * `unfinished`: an account was made and the approval stopped (Remove and Finish); a lease of this administrator's own
 * from a closed tab counts too. `approved`: waiting for the person to choose a password (Copy set-up link).
 * `asked`: approved, but the link expired and the person asked for a new one (Send new link).
 */
export type SignupKind = 'waiting' | 'busy' | 'unfinished' | 'approved' | 'asked'

export function kindOf(row: SignupRow, me: string | null, now: number): SignupKind {
  // the person found the link expired and asked for a new one: it waits for the owner again
  if (row.state === 'approved') return row.linkAskedAt ? 'asked' : 'approved'
  if (row.state === 'unfinished') return 'unfinished'
  if (row.state === 'approving') {
    const held = row.lease && Date.parse(row.lease.until) > now
    const mine = !!row.lease && !!me && normaliseId(row.lease.by) === normaliseId(me)
    if (held && !mine) return 'busy'
    return row.jellyfinUserId ? 'unfinished' : 'waiting'
  }
  return 'waiting'
}

/** The board's two parts: requests to decide (newest first), then approved and half-made ones. */
export function groupRows(rows: readonly SignupRow[], me: string | null, now: number): { decide: SignupRow[]; later: SignupRow[] } {
  const sorted = [...rows].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  const decide: SignupRow[] = []
  const later: SignupRow[] = []
  for (const r of sorted) {
    const k = kindOf(r, me, now)
    if (k === 'waiting' || k === 'busy' || k === 'asked') decide.push(r)
    else later.push(r)
  }
  return { decide, later }
}

/** What the badge counts: requests that wait for the owner (to decide, or to finish). */
export function badgeCount(rows: readonly SignupRow[], me: string | null, now: number): number {
  return rows.filter((r) => kindOf(r, me, now) !== 'approved').length
}

const UNITS = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
] as const

/** "2 hours", "6 days" (no "ago": the column says Waiting). Under a minute reads as one minute. */
export function durationText(ms: number, lang: string): string {
  const [unit, size] = UNITS.find(([, s]) => ms >= s) ?? UNITS[2]
  const n = Math.max(1, Math.floor(ms / size))
  return new Intl.NumberFormat(lang, { style: 'unit', unit, unitDisplay: 'long' }).format(n)
}

/** Whole days left until `iso` (rounded up), 0 when it has passed. */
export function daysLeft(iso: string | null, now: number): number {
  if (!iso) return 0
  const ms = Date.parse(iso) - now
  return ms > 0 ? Math.ceil(ms / 86_400_000) : 0
}

/** A language's name in that language ("עברית", "English"), so the owner sees what the person chose. */
export function languageName(code: string): string {
  try {
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code)
    return name ? name.charAt(0).toLocaleUpperCase(code) + name.slice(1) : code
  } catch {
    return code
  }
}

/** True when Jellyfin already has an account of that name (Jellyfin compares names ignoring case). */
export function nameTaken(name: string, existing: readonly (string | null | undefined)[]): boolean {
  const n = name.trim().normalize('NFC').toLocaleUpperCase()
  return n !== '' && existing.some((e) => (e ?? '').normalize('NFC').toLocaleUpperCase() === n)
}

/** The account a reset request names, as the admin panel sees it (Jellyfin compares names ignoring case). */
export interface ResetAccount {
  id: string
  name: string
  admin: boolean
  disabled: boolean
  /** Disabled by too many wrong passwords (not by an administrator on purpose). */
  lockedOut: boolean
  lastLogin: string | null
}

type UserLike = {
  Id?: string | null
  Name?: string | null
  LastLoginDate?: string | null
  Policy?: { IsAdministrator?: boolean; IsDisabled?: boolean; InvalidLoginAttemptCount?: number; LoginAttemptsBeforeLockout?: number } | null
}

/**
 * Jellyfin disables an account when its wrong-password count reaches the limit and leaves the count there
 * (UserManager.cs:636-640); a deliberately disabled account looks the same except for that count. The limit -1 means
 * none, 0 means Jellyfin's default of 3 (UserManager.cs:816-821).
 *
 * `enforced` is whether this Jellyfin really locks (users/lockout.ts: from 12.0). Before that the count can pass the
 * limit on an account that stays enabled, so a later deliberate disable would read as a lockout and be undone by a
 * reset without the owner's tick (security review, F03 follow-up): there, and while the version is unknown, no
 * disabled account counts as locked out.
 */
export function isLockedOut(p: UserLike['Policy'], enforced: boolean | null): boolean {
  if (!p?.IsDisabled || enforced !== true) return false
  const limit = p.LoginAttemptsBeforeLockout ?? -1
  const effective = limit > 0 ? limit : limit === 0 ? 3 : Infinity
  return (p.InvalidLoginAttemptCount ?? 0) >= effective
}

export function findAccount(name: string, users: readonly UserLike[], lockoutEnforced: boolean | null): ResetAccount | null {
  const want = name.trim().normalize('NFC').toLocaleUpperCase()
  const u = users.find((x) => (x.Name ?? '').normalize('NFC').toLocaleUpperCase() === want && x.Id)
  if (!u?.Id) return null
  return { id: normaliseId(u.Id) ?? u.Id, name: u.Name ?? name, admin: !!u.Policy?.IsAdministrator, disabled: !!u.Policy?.IsDisabled, lockedOut: isLockedOut(u.Policy, lockoutEnforced), lastLogin: u.LastLoginDate ?? null }
}

type DeviceLike = { Id?: string | null; Name?: string | null; AppName?: string | null; DateLastActivity?: string | null; LastUserId?: string | null }

/**
 * Whether the asking browser is signed in to this account now (password-reset-plan 4.5): information for the owner,
 * not a gate (owner, 2026-12-08). null when the request carries no device id.
 *
 * Only a device whose last user IS this account counts: `GET /Devices?userId=` lists every device that user may see
 * (all of them for an administrator or a user with access to all devices), so a stranger signed in as someone else on
 * the same browser would otherwise show as "seen" and get the new password on their screen. Jellyfin 10.11 also
 * deletes a device's record on sign-out (SessionManager.Logout), so "not seen" usually just means "signed out".
 */
export function deviceSeen(deviceId: string | null | undefined, devices: readonly DeviceLike[], userId: string): { seen: true; name: string; lastUsed: string | null } | { seen: false } | null {
  if (!deviceId) return null
  const me = normaliseId(userId) ?? userId
  const d = devices.find((x) => x.Id === deviceId && !!x.LastUserId && (normaliseId(x.LastUserId) ?? x.LastUserId) === me)
  if (!d) return { seen: false }
  const name = [d.Name, d.AppName].filter(Boolean).join(' · ')
  return { seen: true, name: name || deviceId, lastUsed: d.DateLastActivity ?? null }
}
