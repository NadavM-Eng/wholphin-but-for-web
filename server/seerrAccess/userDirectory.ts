// Which Seerr account belongs to which Jellyfin user: Seerr's user list, read at most once a minute for everyone together, matched on the Jellyfin id; exactly one account or no match at all.

/** Design: docs/spec/auth/seerr-no-sign-in-plan.md 2; security review 9, M6 and "Low" (one re-read a minute in total). */

/** One Seerr account as the list gives it; nothing else (no names, no e-mail) is kept. */
export interface SeerrUserLink {
  id: number
  jellyfinUserId: string | null
}

/** A Seerr account found for a person; only this module makes them (viewerActor.ts accepts nothing else). */
export interface SeerrMatch {
  readonly seerrUserId: number
  readonly jellyfinUserId: string | null
}

export type MatchResult = { kind: 'one'; match: SeerrMatch } | { kind: 'none' } | { kind: 'many'; count: number }

const minted = new WeakSet<SeerrMatch>()

export function isSeerrMatch(m: unknown): m is SeerrMatch {
  return typeof m === 'object' && m !== null && minted.has(m as SeerrMatch)
}

function mint(seerrUserId: number, jellyfinUserId: string | null): SeerrMatch {
  const m = Object.freeze({ seerrUserId, jellyfinUserId })
  minted.add(m)
  return m
}

/** Jellyfin ids compared as lowercase 32-hex (Seerr's own column has no unique rule and no fixed form). */
export function jellyfinKey(id: unknown): string | null {
  if (typeof id !== 'string') return null
  const k = id.replace(/-/g, '').toLowerCase()
  return /^[0-9a-f]{32}$/.test(k) ? k : null
}

export interface UserDirectoryOptions {
  /** Reads Seerr's whole user list (paged by the caller); throws when Seerr cannot be asked. */
  listUsers: () => Promise<SeerrUserLink[]>
  now?: () => number
  /** At most one re-read in this time, for everyone together. */
  refreshMs?: number
}

export function createUserDirectory(opts: UserDirectoryOptions) {
  const now = opts.now ?? Date.now
  const refreshMs = opts.refreshMs ?? 60_000
  let byJellyfin = new Map<string, number[]>()
  let users: SeerrUserLink[] = []
  let readAt = -Infinity
  let loaded = false
  let inFlight: Promise<void> | null = null

  function load(list: SeerrUserLink[]) {
    const next = new Map<string, number[]>()
    const kept: SeerrUserLink[] = []
    for (const u of list) {
      if (!Number.isSafeInteger(u.id) || u.id < 1) continue
      const k = jellyfinKey(u.jellyfinUserId)
      kept.push({ id: u.id, jellyfinUserId: k })
      if (!k) continue
      const ids = next.get(k) ?? []
      if (!ids.includes(u.id)) ids.push(u.id)
      next.set(k, ids)
    }
    byJellyfin = next
    users = kept
    loaded = true
  }

  /** Reads the list again unless it was read within the minute (`force`: an administrator's action, read now). */
  async function refresh(force = false): Promise<void> {
    if (inFlight) return inFlight
    if (!force && now() - readAt < refreshMs) return
    inFlight = (async () => {
      try {
        const list = await opts.listUsers()
        load(list)
        readAt = now()
      } catch (e) {
        // a failed read waits its minute too, so a Seerr outage is not asked once per viewer
        readAt = now()
        if (!loaded) throw e
      } finally {
        inFlight = null
      }
    })()
    return inFlight
  }

  function lookup(jellyfinUserId: string): MatchResult {
    const k = jellyfinKey(jellyfinUserId)
    if (!k) return { kind: 'none' }
    const ids = byJellyfin.get(k) ?? []
    if (ids.length > 1) return { kind: 'many', count: ids.length }
    if (ids.length === 0) return { kind: 'none' }
    return { kind: 'one', match: mint(ids[0], k) }
  }

  return {
    refresh,
    /** The person's Seerr account: exactly one, none, or more than one (refused, and shown in the admin panel). */
    async match(jellyfinUserId: string): Promise<MatchResult> {
      await refresh()
      return lookup(jellyfinUserId)
    },
    /** From the last read, without asking Seerr. */
    peek: lookup,
    stats() {
      let duplicateLinks = 0
      for (const ids of byJellyfin.values()) if (ids.length > 1) duplicateLinks += 1
      return { loaded, users: users.length, duplicateLinks }
    },
    /**
     * Some account other than the owner's, for the connection check's test that Seerr honours X-Api-User
     * (security review 9, S3); null when Seerr has only its owner.
     */
    probe(): SeerrMatch | null {
      const u = users.find((x) => x.id !== 1)
      return u ? mint(u.id, u.jellyfinUserId) : null
    },
  }
}

export type UserDirectory = ReturnType<typeof createUserDirectory>
