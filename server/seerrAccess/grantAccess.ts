// Giving a person request access in Seerr (admin side only, on an administrator's click): checked in Jellyfin first, imported into Seerr from Jellyfin if they have no account, then request permission added; the only writes our server makes in Seerr.
import type { AccessGrant, SeerrAccessErrorCode } from '../../src/api/seerrAccess/types.ts'
import { tokenFromAuthorization } from '../adminCheck.ts'
import { ownerActor } from './ownerActor.ts'
import { SeerrUnavailable, type SeerrClient } from './seerrClient.ts'
import type { UserDirectory } from './userDirectory.ts'
import { autoApproveOf, canRequest, PERM } from './viewerRules.ts'

/** Design: docs/spec/auth/seerr-no-sign-in-plan.md 4; security review 9 (M4, M6, M7, Q2). */

export class GrantError extends Error {
  readonly code: SeerrAccessErrorCode
  constructor(code: SeerrAccessErrorCode, message: string) {
    super(message)
    this.name = 'GrantError'
    this.code = code
  }
}

export interface GrantOptions {
  client: SeerrClient
  directory: UserDirectory
  /** Where this server reaches Jellyfin. */
  jellyfinUrl: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

export function createGrant(opts: GrantOptions) {
  const doFetch = opts.fetchImpl ?? fetch
  const base = opts.jellyfinUrl.replace(/\/+$/, '')
  const owner = ownerActor()

  /** M7: the person as the approving administrator's own Jellyfin sees them; the exact Id Seerr will match. */
  async function jellyfinUser(jellyfinUserId: string, adminAuthorization: string | undefined): Promise<{ id: string; name: string }> {
    const token = tokenFromAuthorization(adminAuthorization)
    if (!token) throw new GrantError('unauthorized', 'Sign in again')
    if (!/^[0-9a-f]{32}$/.test(jellyfinUserId)) throw new GrantError('invalid', 'Not a Jellyfin user id')
    let res: Response
    try {
      res = await doFetch(`${base}/Users/${jellyfinUserId}`, {
        headers: { Authorization: `MediaBrowser Token="${token}"`, Accept: 'application/json' },
        signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
        redirect: 'error',
      })
    } catch {
      throw new GrantError('unreachable', 'Jellyfin did not answer')
    }
    if (res.status === 404 || res.status === 400) throw new GrantError('user_gone', 'This Jellyfin account no longer exists')
    if (res.status === 401 || res.status === 403) throw new GrantError('forbidden', 'Jellyfin refused')
    if (!res.ok) throw new GrantError('unreachable', 'Jellyfin did not answer')
    const u = (await res.json().catch(() => null)) as { Id?: unknown; Name?: unknown; HasPassword?: unknown; Policy?: { IsDisabled?: unknown } } | null
    const id = u?.Id
    // the exact string Seerr compares with its own Jellyfin list: 32 lowercase hex, and the person asked about
    if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id) || id !== jellyfinUserId) throw new GrantError('user_gone', 'This Jellyfin account no longer exists')
    if (u?.Policy?.IsDisabled === true) throw new GrantError('not_eligible', 'This Jellyfin account is disabled')
    // M4: an account anyone can sign in to never gets request access
    if (u?.HasPassword !== true) throw new GrantError('not_eligible', 'This Jellyfin account has no password')
    return { id, name: typeof u?.Name === 'string' ? u.Name.slice(0, 120) : '' }
  }

  /** The grant, and the person's Jellyfin name for the list. */
  return async function grant(jellyfinUserId: string, adminAuthorization: string | undefined): Promise<{ grant: AccessGrant; name: string }> {
    const { id, name } = await jellyfinUser(jellyfinUserId, adminAuthorization)
    return { grant: await giveAccess(id), name }
  }

  async function giveAccess(id: string): Promise<AccessGrant> {
    try {
      await opts.directory.refresh(true)
      let found = opts.directory.peek(id)
      let imported = false
      if (found.kind === 'many') throw new GrantError('account_conflict', 'More than one Seerr account is linked to this person')
      if (found.kind === 'none') {
        // one id at a time (a name clash fails part-way in Seerr otherwise)
        const r = await opts.client.call(owner, '/user/import-from-jellyfin', { method: 'POST', body: { jellyfinUserIds: [id] } })
        if (r.status !== 201 && r.status !== 200) throw new GrantError('unknown', `Seerr refused the import (${r.status})`)
        imported = true
        await opts.directory.refresh(true)
        found = opts.directory.peek(id)
        if (found.kind === 'many') throw new GrantError('account_conflict', 'More than one Seerr account is linked to this person')
        if (found.kind !== 'one') throw new GrantError('unknown', 'Seerr did not make the account')
      }
      const seerrUserId = found.match.seerrUserId
      // Seerr's owner can request already, and Seerr refuses to change its permissions
      if (seerrUserId === 1) return { seerrUserId, imported, autoApprove: 'all' }
      const read = await opts.client.call(owner, `/user/${seerrUserId}/settings/permissions`)
      const current = (read.data as { permissions?: unknown } | null)?.permissions
      if (read.status !== 200 || !Number.isSafeInteger(current)) throw new GrantError('unknown', `Seerr did not give the permissions (${read.status})`)
      let perms = current as number
      if (!canRequest(perms)) {
        // Q2: request permission added to the set just read, nothing removed (Seerr replaces the whole set)
        const w = await opts.client.call(owner, `/user/${seerrUserId}/settings/permissions`, { method: 'POST', body: { permissions: perms | PERM.REQUEST } })
        const after = (w.data as { permissions?: unknown } | null)?.permissions
        if (w.status !== 200) throw new GrantError('unknown', `Seerr refused the permission (${w.status})`)
        perms = Number.isSafeInteger(after) ? (after as number) : perms | PERM.REQUEST
      }
      return { seerrUserId, imported, autoApprove: autoApproveOf(perms) }
    } catch (e) {
      if (e instanceof SeerrUnavailable) throw new GrantError('unreachable', 'Seerr did not answer')
      throw e
    }
  }
}

export type Grant = ReturnType<typeof createGrant>
