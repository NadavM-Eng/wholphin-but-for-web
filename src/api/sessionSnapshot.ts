// The signed-in user's first-screen data kept in localStorage (experiment, perf/exotic), so a repeat visit shows the last Home at once and refreshes it in the background.
import type { UserDto } from '@jellyfin/sdk/lib/generated-client/models'
import { dehydrate, hydrate, type DehydratedState, type Query, type QueryClient } from '@tanstack/react-query'
import { readJson, removeKey, writeJson } from '../lib/storage'
import { useSessionStore, userKey } from '../stores/session'

const PREFIX = 'wholphin.snapshot.v1.'
/** Older snapshots are not shown: after a week away the first screen waits for the server, as without one. */
const MAX_AGE_MS = 7 * 24 * 60 * 60_000
/** What the first screen (drawer, Home) reads: `[serverId, userId, <kind>, ...]`. */
const KINDS = new Set(['userViews', 'libraries', 'recordingFolders', 'home', 'displayPreferences'])
/**
 * Of `home`, only Home's own settings and rows: a "View more" grid drawn at once from a snapshot after a reload
 * comes before its scroll restore, which then leaves the restored card cut off.
 */
const HOME_PARTS = new Set(['settings', 'row'])

export interface SessionSnapshot {
  savedAt: number
  /** `GET /Users/Me` as last answered: the session starts from it and is confirmed in the background. */
  userDto: UserDto
  queries: DehydratedState
}

const storageKey = (serverId: string, userId: string) => PREFIX + userKey(serverId, userId)

function belongsTo(q: Query, serverId: string, userId: string): boolean {
  const k = q.queryKey
  if (k[0] !== serverId || k[1] !== userId || typeof k[2] !== 'string' || !KINDS.has(k[2])) return false
  return k[2] !== 'home' || (typeof k[3] === 'string' && HOME_PARTS.has(k[3]))
}

export function loadSnapshot(serverId: string, userId: string): SessionSnapshot | null {
  const s = readJson<SessionSnapshot>(storageKey(serverId, userId))
  if (!s || typeof s.savedAt !== 'number' || !s.userDto || !s.queries) return null
  return Date.now() - s.savedAt > MAX_AGE_MS ? null : s
}

export function saveSnapshot(qc: QueryClient, serverId: string, userId: string, userDto: UserDto): void {
  const queries = dehydrate(qc, { shouldDehydrateQuery: (q) => q.state.status === 'success' && belongsTo(q, serverId, userId) })
  if (!queries.queries.length) return
  writeJson(storageKey(serverId, userId), { savedAt: Date.now(), userDto, queries } satisfies SessionSnapshot)
}

/** Puts the snapshot's answers in the cache, marked stale: what a page reads shows now and is asked for again. */
export function restoreSnapshot(qc: QueryClient, snap: SessionSnapshot, serverId: string, userId: string): void {
  hydrate(qc, snap.queries)
  void qc.invalidateQueries({ predicate: (q) => belongsTo(q, serverId, userId), refetchType: 'none' })
}

export function clearSnapshot(serverId: string, userId: string): void {
  removeKey(storageKey(serverId, userId))
}

let installed = false

/**
 * Saves the current user's snapshot now and then and when the page is hidden, and deletes a user's snapshot as soon
 * as their token is gone (sign-out, expiry, removal), so nothing of theirs stays behind.
 */
export function installSnapshotSaving(qc: QueryClient): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  const save = () => {
    const s = useSessionStore.getState()
    const cur = s.current
    // a profile that does not stay signed in leaves nothing of its own in this browser (F6)
    if (cur && s.users[userKey(cur.server.id, cur.user.id)]?.accessToken) saveSnapshot(qc, cur.server.id, cur.user.id, cur.userDto)
  }
  window.setInterval(save, 30_000)
  window.addEventListener('pagehide', save)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') save()
  })
  useSessionStore.subscribe((s, prev) => {
    for (const [key, u] of Object.entries(prev.users)) {
      const now = s.users[key]
      if (u.accessToken && !now?.accessToken) clearSnapshot(u.serverId, u.id)
    }
  })
}
