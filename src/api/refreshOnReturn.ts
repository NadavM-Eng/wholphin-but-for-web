// Refresh on return: when the person comes back to the tab or the window, the queries on screen whose data is stale are read again in place; nothing is read while the tab is hidden.
import { focusManager, type Query } from '@tanstack/react-query'

/** A tab switch fires `visibilitychange` and then `focus`: one refresh for both. */
export const RETURN_THROTTLE_MS = 2000

/**
 * Key parts of lists drawn at random (suggestions, genre tiles, the music player's backdrops) and of searches on
 * other services (subtitles): reading them again would reshuffle or re-search what the person is looking at.
 */
const UNSTABLE_PARTS = new Set(['suggestions', 'genreImages', 'nowPlayingBackdrops', 'remote-subtitles'])

/** True for a query whose answer changes on every read (random order), so a background refresh must leave it. */
export function isUnstableContent(q: Pick<Query, 'queryKey'>): boolean {
  for (const part of q.queryKey) if (typeof part === 'string' && UNSTABLE_PARTS.has(part)) return true
  // a grid or row sorted at random carries 'Random' somewhere in its request
  return JSON.stringify(q.queryKey).includes('"Random"')
}

/**
 * The query client's `refetchOnWindowFocus`: stale queries refresh on return, random ones keep what they show.
 * The admin panel's queries are left to its own return handling (src/features/admin/api/refreshOnReturn.ts).
 */
export const refetchOnReturn = (q: Query): boolean => q.queryKey[2] !== 'admin' && !isUnstableContent(q)

let installed = false

/**
 * TanStack's own focus tracking listens to `visibilitychange` only; this adds the window's `focus` (another window
 * was in front while this tab stayed visible) and marks the tab unfocused while it is hidden. Only queries that
 * are stale and on screen refresh (TanStack checks both); the rest wait until they are shown again.
 */
export function installRefreshOnReturn(win: Pick<Window, 'addEventListener' | 'removeEventListener'> = window, doc: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'> = document): void {
  if (installed) return
  installed = true
  focusManager.setEventListener((setFocused) => {
    let last = 0
    const back = () => {
      if (doc.visibilityState === 'hidden') return
      const now = Date.now()
      if (now - last < RETURN_THROTTLE_MS) return
      last = now
      // false then true: TanStack refreshes only on a change to focused
      setFocused(false)
      setFocused(true)
    }
    const onVisibility = () => (doc.visibilityState === 'hidden' ? setFocused(false) : back())
    doc.addEventListener('visibilitychange', onVisibility)
    win.addEventListener('focus', back)
    return () => {
      doc.removeEventListener('visibilitychange', onVisibility)
      win.removeEventListener('focus', back)
    }
  })
}

/** For tests: lets `installRefreshOnReturn` run again. */
export function resetRefreshOnReturnForTests(): void {
  installed = false
  focusManager.setFocused(undefined)
}
