// Phone Back closes the open overlay (menu, dialog, sheet, drawer) instead of leaving the page under it.
//
// The TV's Back closes the top overlay first. In a browser, Android's Back button and Back gesture are a history
// Back, which left the page and unmounted the overlay with it. A `CloseWatcher` (Chromium 120+, Android included)
// receives that Back while an overlay is open and the history stays as it is: no extra entries, so Forward,
// the app's own Back buttons, the back-stack mirror (src/app/shell/historyMirror.ts) and scroll restoration
// are untouched, and nothing is left behind when the overlay closes another way. Without CloseWatcher (Safari,
// older browsers) Back keeps its old meaning. Escape stays with each overlay's own key handling: a close
// request that comes from an Escape key press is ignored here, so no overlay is closed twice.
//
// Two browser rules shape the rest. A close request destroys its watcher, so one whose overlay is still open
// afterwards (an onClose that asks to confirm, or only navigates) gets a new watcher. And watchers created without a
// fresh user activation are grouped, and one Back closes the whole group: only the overlay opened last acts on it,
// the others keep their place (each gets a new watcher).

import { useEffect, useRef } from 'react'

interface CloseWatcherLike {
  onclose: ((e: Event) => void) | null
  destroy(): void
}
type CloseWatcherCtor = new () => CloseWatcherLike

const ctor = (): CloseWatcherCtor | undefined =>
  typeof window === 'undefined' ? undefined : (window as unknown as { CloseWatcher?: CloseWatcherCtor }).CloseWatcher

/** An Escape key press reaches the overlays' own handlers; its close request (desktop Chromium) must not as well. */
let lastEscape = -Infinity
let listening = false
function listenForEscape() {
  if (listening || typeof window === 'undefined') return
  listening = true
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') lastEscape = performance.now()
  }, true)
}
/** How long after an Escape key press a close request counts as that key's. */
const ESCAPE_WINDOW_MS = 300

/** How long after a close request an overlay that is still open counts as one that stays (it gets a new watcher). */
export const REARM_AFTER_MS = 150

/** The open overlays, oldest first: a Back acts on the last one only. */
const open: object[] = []
export const isTopOverlay = (token: object) => open[open.length - 1] === token

/** While `isOpen`, the system Back (Android button or gesture) calls `onClose` instead of going back in history. */
export function useCloseOnBack(isOpen: boolean, onClose: () => void) {
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })
  useEffect(() => {
    const Watcher = ctor()
    if (!isOpen || !Watcher) return
    listenForEscape()
    const token = {}
    open.push(token)
    let watcher: CloseWatcherLike | null = null
    let timer: ReturnType<typeof setTimeout> | null = null
    let live = true
    const arm = () => {
      if (!live) return
      try {
        watcher = new Watcher()
      } catch {
        watcher = null
        return
      }
      watcher.onclose = () => {
        watcher = null
        if (performance.now() - lastEscape >= ESCAPE_WINDOW_MS && isTopOverlay(token)) latest.current()
        // still open a moment later (the close was another overlay's, or onClose kept it): watch again
        timer = setTimeout(arm, REARM_AFTER_MS)
      }
    }
    arm()
    return () => {
      live = false
      if (timer) clearTimeout(timer)
      watcher?.destroy()
      open.splice(open.indexOf(token), 1)
    }
  }, [isOpen])
}
