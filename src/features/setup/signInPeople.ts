// The people on the sign-in page as plain data: saved users of this browser merged with the server's public users, the name filter, and the grid-row maths for the password panel.
import type { UserDto } from '@jellyfin/sdk/lib/generated-client/models'
import { normalizeId } from '../../lib/ids'
import type { SavedUser } from '../../stores/session'
import { hasNoPassword } from './setupHelpers'

/** A circle on "Who's watching?" (upstream JellyfinUserAndImage): saved users are `saved`. */
export interface SignInPerson {
  id: string
  name: string | null
  imageTag: string | null
  /** the saved row; null for a public user that was never signed in here */
  saved: SavedUser | null
  /** the server lists this user as having no password (hasNoPassword): a press signs in without asking */
  noPassword: boolean
}

/** From this many people on, the page shows the "Type a name" filter (board SI-Desktop-28). */
export const FILTER_FROM = 12
/** Above this many people the page also says how many there are (board: "28 people", not for 3). */
export const COUNT_FROM = 4
/** Up to this many circles (people plus "Another account") the page uses the big circles (board SI-Desktop-3). */
export const FEW_MAX = 5

/**
 * Saved users of the server first, then its public users that are not saved here (SwitchUserViewModel.kt:280-300:
 * `knownUsers + publicUsers`). A saved user's picture follows the server's current tag when the server lists them.
 */
export function mergeSignInPeople(saved: readonly SavedUser[], publicUsers: readonly UserDto[]): SignInPerson[] {
  const known = new Set(saved.map((u) => u.id))
  const listed: SignInPerson[] = saved.map((u) => ({ id: u.id, name: u.name, imageTag: u.primaryImageTag, saved: u, noPassword: false }))
  const publicTags = new Map<string, string | null>()
  const open = new Set<string>()
  for (const p of publicUsers) {
    const id = normalizeId(p.Id)
    if (!id) continue
    publicTags.set(id, p.PrimaryImageTag ?? null)
    if (hasNoPassword(p)) open.add(id)
    if (known.has(id)) continue
    listed.push({ id, name: p.Name ?? null, imageTag: p.PrimaryImageTag ?? null, saved: null, noPassword: false })
  }
  for (const u of listed) {
    if (u.saved && publicTags.has(u.id)) u.imageTag = publicTags.get(u.id) ?? null
    u.noPassword = open.has(u.id)
  }
  return listed
}

/** Lower case, accents and Hebrew points removed, so "José" matches "jose". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()
}

/** People whose name contains the query (case and accents ignored); an empty query keeps everyone. */
export function filterPeople<P extends { name: string | null; id: string }>(people: readonly P[], query: string): P[] {
  const q = fold(query.trim())
  if (!q) return [...people]
  return people.filter((p) => fold(p.name ?? p.id).includes(q))
}

/** Number of columns a CSS grid really uses: the tracks of `grid-template-columns` wider than zero (auto-fit collapses the rest). */
export function countTracks(gridTemplateColumns: string): number {
  return gridTemplateColumns
    .trim()
    .split(/\s+/)
    .filter((v) => parseFloat(v) > 0).length
}

/**
 * Where the password panel goes in a grid of `total` cells with `columns` per row: after the row of cell `index`
 * (board SI-Desktop-28: "the password panel opens under the chosen person's row"). Returns the number of cells before it.
 */
export function panelSlot(index: number, columns: number, total: number): number {
  const cols = Math.max(1, columns)
  return Math.min(total, (Math.floor(index / cols) + 1) * cols)
}

/** True when a press on this person asks for a password (or a PIN) first: the circle shows the lock. */
export function asksForSecret(p: SignInPerson): boolean {
  if (p.saved?.accessToken && !p.saved.requireLogin) return !!p.saved.pin?.trim()
  return !p.noPassword
}
