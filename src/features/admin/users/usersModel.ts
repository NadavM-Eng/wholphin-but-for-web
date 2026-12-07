// Pure helpers of the Users pages: who is active now, the list's search, filter and sort, a user's tags, library access and the draft labels.
import type { SessionInfoDto, UserDto, UserPolicy } from '@jellyfin/sdk/lib/generated-client/models'
import { normaliseId } from '../overview/statsModel'

export const USER_FILTERS = ['all', 'active', 'admins', 'disabled', 'hidden'] as const
export type UserFilter = (typeof USER_FILTERS)[number]
export const USER_SORTS = ['seen', 'name'] as const
export type UserSort = (typeof USER_SORTS)[number]

/** Rows shown before "Show 30 more", and each step. */
export const USERS_PAGE = 30

/** Users with a session that is active right now. */
export function activeUserIds(sessions: readonly SessionInfoDto[] | undefined): Set<string> {
  const out = new Set<string>()
  for (const s of sessions ?? []) {
    const id = normaliseId(s.UserId)
    if (id && s.IsActive !== false) out.add(id)
  }
  return out
}

export interface UserRow {
  id: string
  name: string
  admin: boolean
  disabled: boolean
  hidden: boolean
  /** The maximum parental rating's value, or null without a limit. */
  maxRating: number | null
  allFolders: boolean
  folders: number
  lastSeen: string | null
  active: boolean
  hasImage: boolean
}

export function toUserRow(u: UserDto, active: Set<string>): UserRow {
  const id = normaliseId(u.Id) ?? ''
  const p = u.Policy
  return {
    id,
    name: u.Name ?? '',
    admin: p?.IsAdministrator === true,
    disabled: p?.IsDisabled === true,
    hidden: p?.IsHidden === true,
    maxRating: p?.MaxParentalRating ?? null,
    allFolders: p?.EnableAllFolders !== false,
    folders: p?.EnabledFolders?.length ?? 0,
    lastSeen: u.LastActivityDate ?? null,
    active: active.has(id),
    hasImage: !!u.PrimaryImageTag,
  }
}

/** Search (case- and accent-blind, anywhere in the name), filter, then sort: last seen puts active people first, then the newest activity, never-seen last. */
export function selectUsers(rows: readonly UserRow[], query: string, filter: UserFilter, sort: UserSort): UserRow[] {
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()
  const q = fold(query.trim())
  const out = rows.filter((r) => {
    if (q && !fold(r.name).includes(q)) return false
    switch (filter) {
      case 'active':
        return r.active
      case 'admins':
        return r.admin
      case 'disabled':
        return r.disabled
      case 'hidden':
        return r.hidden
      default:
        return true
    }
  })
  const byName = (a: UserRow, b: UserRow) => a.name.localeCompare(b.name)
  if (sort === 'name') return out.sort(byName)
  return out.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1
    // people active now keep a fixed order (their last activity changes with every progress report)
    if (a.active) return byName(a, b)
    const ta = a.lastSeen ? Date.parse(a.lastSeen) : -Infinity
    const tb = b.lastSeen ? Date.parse(b.lastSeen) : -Infinity
    return tb - ta || byName(a, b)
  })
}

export interface UserCounts {
  total: number
  active: number
  admins: number
  disabled: number
}

export function countUsers(rows: readonly UserRow[]): UserCounts {
  return {
    total: rows.length,
    active: rows.filter((r) => r.active).length,
    admins: rows.filter((r) => r.admin).length,
    disabled: rows.filter((r) => r.disabled).length,
  }
}

/** What a user's page edits: the name and the whole policy. */
export interface UserDraftValue {
  name: string
  policy: UserPolicy
}

/** Bits per second the server stores for the streaming limit ↔ the Mbit/s the page shows (0 = no limit). */
export const bitsToMbit = (bits: number | null | undefined): number | null => (bits && bits > 0 ? Math.round((bits / 1_000_000) * 10) / 10 : null)
export const mbitToBits = (mbit: number | null): number => (mbit && mbit > 0 ? Math.round(mbit * 1_000_000) : 0)

/** Hours of an access schedule ("08:00–21:30"); the server stores hours as decimals (21.5). */
export function hourText(h: number): string {
  const whole = Math.floor(h)
  const min = Math.round((h - whole) * 60)
  return `${String(whole).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

/** True when `id` names this account (ids compare without dashes and case). */
export const sameUser = (a: string | null | undefined, b: string | null | undefined) => normaliseId(a) != null && normaliseId(a) === normaliseId(b)

/** A schedule's day in the page's language (the server's names for single days, ours for the groups). */
export function dayName(t: (k: string) => string, day: string | undefined, locale?: string): string {
  if (!day) return ''
  if (day === 'Everyday' || day === 'Weekday' || day === 'Weekend') return t(`web_admin_user_day_${day}`)
  const index = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(day)
  if (index < 0) return day
  // 2024-01-07 was a Sunday
  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 7 + index)))
}

