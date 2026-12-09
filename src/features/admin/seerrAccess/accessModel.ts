// Rules of the admin "Request access" queue and the Seerr connection page: who waits, in what order, the badge count, and the words for a connection state or a refused action.

import type { AccessGrant, AccessReason, AccessRow, SeerrConnection, SeerrConnectionState } from '../../../api/seerrAccess/types'

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0)

/** Waiting asks, the longest waiting first; decided ones, the latest decision first. */
export function groupAsks(rows: readonly AccessRow[]): { waiting: AccessRow[]; decided: AccessRow[] } {
  const waiting = rows.filter((r) => r.state === 'waiting').sort((a, b) => time(a.createdAt) - time(b.createdAt))
  const decided = rows
    .filter((r) => r.state !== 'waiting')
    .sort((a, b) => time(b.decidedAt ?? b.createdAt) - time(a.decidedAt ?? a.createdAt))
  return { waiting, decided }
}

/** The badge: asks still waiting for a decision. */
export const waitingCount = (rows: readonly AccessRow[]): number => rows.filter((r) => r.state === 'waiting').length

/** The headline of a connection state. */
export const STATE_KEY: Record<SeerrConnectionState, string> = {
  ok: 'web_admin_seerr_state_ok',
  bad_key: 'web_admin_seerr_state_bad_key',
  unreachable: 'web_admin_seerr_state_unreachable',
  not_configured: 'web_admin_seerr_state_not_configured',
  csrf_on: 'web_admin_seerr_state_csrf_on',
  jellyfin_login_off: 'web_admin_seerr_state_jellyfin_login_off',
  unsafe: 'web_admin_seerr_state_unsafe',
}

/** The colour of a state: fine, needs the administrator, or off. */
export const stateTone = (s: SeerrConnectionState): 'good' | 'bad' | 'off' => (s === 'ok' ? 'good' : s === 'not_configured' ? 'off' : 'bad')

/** The key field is offered unless the server's configuration owns the key. */
export const keyEditable = (c: SeerrConnection | null | undefined): boolean => c?.source !== 'env'

/** Error codes of src/api/seerrAccess, with the words for each; anything else is said plainly. */
const ERROR_KEY: Record<string, string> = {
  not_configured: 'web_admin_access_error_not_configured',
  unreachable: 'web_admin_access_error_unreachable',
  user_gone: 'web_admin_access_error_user_gone',
  bad_key: 'web_admin_seerr_state_bad_key',
  env_key: 'web_admin_seerr_source_env',
  csrf_on: 'web_admin_seerr_state_csrf_on',
  jellyfin_login_off: 'web_admin_seerr_state_jellyfin_login_off',
  unsafe: 'web_admin_seerr_state_unsafe',
  not_eligible: 'web_admin_access_error_not_eligible',
  account_conflict: 'web_admin_access_error_account_conflict',
  rate_limited: 'web_admin_access_error_busy',
  too_many: 'web_admin_access_error_busy',
}

/** The error code an action failed with, from the module's `{ code }` errors. */
export function errorCode(e: unknown): string | null {
  if (e && typeof e === 'object' && 'code' in e && typeof (e as { code: unknown }).code === 'string') return (e as { code: string }).code
  return null
}

/** The words for a failed action: a known code's own sentence, else "something went wrong". */
export const errorKey = (e: unknown): string => ERROR_KEY[errorCode(e) ?? ''] ?? 'web_admin_access_error_other'

/** A pasted key, trimmed; empty means nothing to test or save. */
export const cleanKey = (raw: string): string => raw.trim()

/**
 * The warning after an approval or the "Requests" tick when Seerr's own default permissions approve the person's
 * requests at once (security review 9, Q2): downloads would start without anyone looking. Null when nothing to say.
 */
export function autoApproveKey(g: AccessGrant | null | undefined): string | null {
  switch (g?.autoApprove) {
    case 'all':
      return 'web_admin_access_auto_all'
    case 'movies':
      return 'web_admin_access_auto_movies'
    case 'tv':
      return 'web_admin_access_auto_tv'
    default:
      return null
  }
}

/** Why a row is on the list: no Seerr account, an account that can't request, or request access given at sign-up. */
export const REASON_KEY: Record<AccessReason, string> = {
  no_account: 'web_admin_access_reason_no_account',
  no_permission: 'web_admin_access_reason_no_permission',
  granted: 'web_admin_access_reason_granted',
}

/** The short line on a decided row when Seerr approves the person's requests by itself. */
export function autoApproveShortKey(g: AccessGrant | null | undefined): string | null {
  const k = autoApproveKey(g)
  return k ? `${k}_short` : null
}

/** What an approved person got in Seerr: a new account (imported from Jellyfin), or request permission added. */
export const grantKey = (g: AccessGrant | null | undefined): string | null =>
  g == null ? null : g.imported ? 'web_admin_access_got_new' : 'web_admin_access_got_permission'
