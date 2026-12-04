// A mirror of upstream's app back stack on top of browser history. Each history index remembers its path
// and its depth above the nearest Home entry, which is what the drawer needs for:
//   - selection highlight (NavDrawerViewModel.updateSelectedIndex walks the stack top-down)
//   - navigateToFromDrawer: the stack becomes exactly [Home, X], so Back from X returns Home
//   - goToHome: pop back to the Home entry instead of pushing a new one
// Kept in sessionStorage so it survives reloads of the tab, like history itself.

export interface StackEntry {
  path: string
  /** 0 = Home; n = n entries above the Home it was reached from */
  depth: number
}

export type NavType = 'PUSH' | 'REPLACE' | 'POP'

const KEY = 'wholphin.shell.stack.v1'
const MAX = 500

const isHome = (path: string) => (path.split('?')[0] || '/') === '/'

/** Pure update of the mirror for a navigation that landed on `idx` with `path`. */
export function updateStack(entries: readonly (StackEntry | null)[], idx: number, path: string, type: NavType): (StackEntry | null)[] {
  const next = entries.slice(0, Math.max(entries.length, idx + 1))
  const below = idx > 0 ? next[idx - 1] : null
  const fresh = (): StackEntry => ({ path, depth: isHome(path) ? 0 : (below?.depth ?? 0) + 1 })
  if (type === 'PUSH') {
    next.length = idx
    next[idx] = fresh()
  } else if (type === 'REPLACE') {
    const prev = next[idx]
    next[idx] = isHome(path) ? { path, depth: 0 } : { path, depth: prev?.depth ?? fresh().depth }
  } else {
    const prev = next[idx]
    next[idx] = prev && prev.path === path ? prev : fresh()
  }
  for (let i = 0; i < next.length; i++) if (next[i] === undefined) next[i] = null
  return next
}

/** Paths of the app stack ending at `idx` (from its Home entry up), oldest first. */
export function stackPaths(entries: readonly (StackEntry | null)[], idx: number): string[] {
  const top = entries[idx]
  if (!top) return []
  const out: string[] = []
  for (let i = idx - top.depth; i <= idx; i++) {
    const e = entries[i]
    if (e) out.push(e.path)
  }
  return out
}

export type DrawerNavPlan =
  | { kind: 'push' }
  | { kind: 'replace' }
  /** go back `delta` entries (negative) to the [Home, Y] entry, then replace it */
  | { kind: 'popThenReplace'; delta: number }

/** `navigateToFromDrawer` on browser history. */
export function planDrawerNav(entries: readonly (StackEntry | null)[], idx: number): DrawerNavPlan {
  const cur = entries[idx]
  if (!cur || cur.depth === 0) return { kind: 'push' }
  if (cur.depth === 1) return { kind: 'replace' }
  const target = idx - (cur.depth - 1)
  const t = entries[target]
  if (target >= 0 && t && t.depth === 1) return { kind: 'popThenReplace', delta: target - idx }
  return { kind: 'push' }
}

export type HomeNavPlan = { kind: 'reload' } | { kind: 'pop'; delta: number } | { kind: 'push' }

/** `goToHome` (or `reloadHome` when already on Home). */
export function planGoHome(entries: readonly (StackEntry | null)[], idx: number): HomeNavPlan {
  const cur = entries[idx]
  if (cur && cur.depth === 0) return { kind: 'reload' }
  if (cur) {
    const target = idx - cur.depth
    const t = entries[target]
    if (target >= 0 && t && t.depth === 0) return { kind: 'pop', delta: target - idx }
  }
  return { kind: 'push' }
}

export function loadStack(): (StackEntry | null)[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(v) ? (v as (StackEntry | null)[]) : []
  } catch {
    return []
  }
}

export function saveStack(entries: readonly (StackEntry | null)[]) {
  try {
    // indexes must stay aligned with history, so old entries are blanked rather than dropped
    const out = entries.length > MAX ? entries.map((e, i) => (i < entries.length - MAX ? null : e)) : entries
    sessionStorage.setItem(KEY, JSON.stringify(out))
  } catch {
    // storage full or blocked: the mirror is a convenience
  }
}

/**
 * How many entries the run of sign-in screens (/setup/...) that ends at `idx` has, counting `idx` itself; 0 when
 * `idx` is not a sign-in screen. Upstream clears the back stack at Home after a sign-in: going back this many minus
 * one entries and replacing that entry with Home leaves no sign-in screen behind Home.
 */
export function setupRunLength(entries: readonly (StackEntry | null)[], idx: number): number {
  let n = 0
  for (let i = idx; i >= 0; i--) {
    const e = entries[i]
    if (!e || !e.path.startsWith('/setup')) break
    n++
  }
  return n
}

/** What `backThenReplace` needs from the page (injected, so the rule can be tested without a browser). */
export interface BackThenReplaceDeps {
  /** history.go(delta) through the router */
  go: (delta: number) => void
  /** the plain replace of the current entry with the destination (Home) */
  replace: () => void
  /** listen for the next popstate; returns the undo */
  onPop: (cb: () => void) => () => void
  /** setTimeout; returns the undo */
  later: (cb: () => void, ms: number) => () => void
}

/** How long the step back may take before it counts as not having happened. */
export const BACK_THEN_REPLACE_TIMEOUT_MS = 1500

/**
 * Steps back `back` entries and replaces the entry it lands on (after a sign-in: the first sign-in screen becomes
 * Home). The popstate listener never outlives the step: when no popstate comes within the timeout (a miscount, a
 * history that did not move), it is removed and the current entry is replaced instead, so the user's next Back is
 * never taken over.
 */
export function backThenReplace(back: number, deps: BackThenReplaceDeps, timeoutMs = BACK_THEN_REPLACE_TIMEOUT_MS) {
  if (back <= 0) {
    deps.replace()
    return
  }
  let done = false
  let stopPop = () => {}
  let stopTimer = () => {}
  const finish = () => {
    if (done) return
    done = true
    stopPop()
    stopTimer()
    deps.replace()
  }
  stopPop = deps.onPop(finish)
  stopTimer = deps.later(finish, timeoutMs)
  deps.go(-back)
}

/** React Router keeps the history index in `history.state.idx`. */
export function historyIndex(): number {
  const s = (typeof window === 'undefined' ? null : window.history.state) as { idx?: unknown } | null
  return typeof s?.idx === 'number' ? s.idx : 0
}
