// The list of people asking to request content (DATA_DIR/seerr-access.json): one waiting ask per person, decided by an administrator, decided ones kept 30 days; no addresses, no Seerr data.
import { randomBytes } from 'node:crypto'
import { ACCESS_NOTE_MAX, ASK_AGAIN_DAYS, type AccessGrant, type AccessReason, type AccessRow, type AccessState, type MyAccess } from '../../src/api/seerrAccess/types.ts'

/** Design: docs/spec/auth/seerr-no-sign-in-plan.md 4. */

export interface StoredAsk {
  id: string
  /** Jellyfin user id, 32 lowercase hex. */
  jellyfinUserId: string
  /** The Jellyfin name when they asked. */
  name: string
  reason: AccessReason
  note: string | null
  state: AccessState
  createdAt: string
  decidedAt: string | null
  /** The administrator's Jellyfin id. */
  decidedBy: string | null
  declineReason: string | null
  granted: AccessGrant | null
}

export interface AccessData {
  asks: StoredAsk[]
}

export const MAX_WAITING = 200
const KEEP_DECIDED_MS = 30 * 24 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

const REASONS: readonly string[] = ['no_account', 'no_permission', 'granted']
const STATES: readonly string[] = ['waiting', 'approved', 'declined']
const AUTO: readonly string[] = ['all', 'movies', 'tv', 'none']
const str = (v: unknown) => (typeof v === 'string' ? v : null)

function reviveGrant(v: unknown): AccessGrant | null {
  const g = v as Partial<AccessGrant> | null
  if (!g || !Number.isSafeInteger(g.seerrUserId) || typeof g.imported !== 'boolean' || !AUTO.includes(g.autoApprove as string)) return null
  return { seerrUserId: g.seerrUserId as number, imported: g.imported, autoApprove: g.autoApprove as AccessGrant['autoApprove'] }
}

/** Keeps well-formed asks only (a hand-edited or older file never breaks the server). */
export function reviveAccessData(raw: unknown): AccessData {
  const list = Array.isArray((raw as { asks?: unknown } | null)?.asks) ? ((raw as { asks: unknown[] }).asks) : []
  const asks: StoredAsk[] = []
  for (const x of list) {
    const a = (x ?? {}) as Record<string, unknown>
    const id = str(a.id)
    const jf = str(a.jellyfinUserId)
    const createdAt = str(a.createdAt)
    if (!id || !jf || !/^[0-9a-f]{32}$/.test(jf) || !createdAt || !REASONS.includes(a.reason as string) || !STATES.includes(a.state as string)) continue
    asks.push({
      id,
      jellyfinUserId: jf,
      name: str(a.name) ?? '',
      reason: a.reason as AccessReason,
      note: str(a.note),
      state: a.state as AccessState,
      createdAt,
      decidedAt: str(a.decidedAt),
      decidedBy: str(a.decidedBy),
      declineReason: str(a.declineReason),
      granted: reviveGrant(a.granted),
    })
  }
  return { asks }
}

/** Control characters, and the invisible marks that change text direction or join words. */
function hidden(c: number): boolean {
  return c < 0x20 || (c >= 0x7f && c <= 0x9f) || (c >= 0x200b && c <= 0x200f) || (c >= 0x202a && c <= 0x202e) || (c >= 0x2060 && c <= 0x2069) || c === 0xfeff
}

/**
 * A person's line, and the owner's decline reason: control and direction-changing characters removed (a note must
 * not reorder the admin panel's text), spaces folded. Null when empty; false when too long.
 */
export function cleanNote(raw: unknown): string | null | false {
  if (raw === undefined || raw === null) return null
  if (typeof raw !== 'string') return false
  const v = [...raw]
    .map((ch) => (hidden(ch.codePointAt(0)!) ? ' ' : ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  if (!v) return null
  return [...v].length > ACCESS_NOTE_MAX ? false : v
}

export function newAskId(): string {
  return `ax_${randomBytes(9).toString('base64url')}`
}

/** Drops decided asks older than 30 days; true when something went. */
export function sweep(d: AccessData, now: number): boolean {
  const before = d.asks.length
  d.asks = d.asks.filter((a) => a.state === 'waiting' || !a.decidedAt || now - Date.parse(a.decidedAt) < KEEP_DECIDED_MS)
  return d.asks.length !== before
}

export function latestOf(d: AccessData, jellyfinUserId: string): StoredAsk | undefined {
  let best: StoredAsk | undefined
  for (const a of d.asks) if (a.jellyfinUserId === jellyfinUserId && (!best || a.createdAt > best.createdAt)) best = a
  return best
}

export function toRow(a: StoredAsk): AccessRow {
  return {
    id: a.id,
    jellyfinUserId: a.jellyfinUserId,
    name: a.name,
    reason: a.reason,
    note: a.note,
    state: a.state,
    createdAt: a.createdAt,
    decidedAt: a.decidedAt,
    decidedBy: a.decidedBy,
    declineReason: a.declineReason,
    granted: a.granted,
  }
}

export const NONE: MyAccess = { state: 'none', reason: null, at: null, canAskAgainAt: null, ownerNote: null }

/** What the person sees of their own latest ask. */
export function myAccessOf(a: StoredAsk | undefined): MyAccess {
  if (!a) return NONE
  const declinedAt = a.state === 'declined' && a.decidedAt ? Date.parse(a.decidedAt) : null
  return {
    state: a.state,
    reason: a.reason,
    at: a.decidedAt ?? a.createdAt,
    canAskAgainAt: declinedAt === null ? null : new Date(declinedAt + ASK_AGAIN_DAYS * DAY_MS).toISOString(),
    ownerNote: a.state === 'declined' ? a.declineReason : null,
  }
}
