// The calendar's keys: D, W, M and A switch the view and T goes to today, when no field has focus and nothing is open.
import { useEffect, useRef } from 'react'
import type { CalendarView } from './types'

export const VIEW_KEYS: Record<CalendarView, string> = { day: 'D', week: 'W', month: 'M', agenda: 'A' }

/** The view a key press asks for, 'today', or null. */
export function shortcutFor(key: string): CalendarView | 'today' | null {
  const k = key.toUpperCase()
  if (k === 'T') return 'today'
  for (const [v, letter] of Object.entries(VIEW_KEYS)) if (letter === k) return v as CalendarView
  return null
}

const isTyping = (el: Element | null) =>
  !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable)

export function useCalendarShortcuts(onView: (v: CalendarView) => void, onToday: () => void) {
  const latest = useRef({ onView, onToday })
  useEffect(() => {
    latest.current = { onView, onToday }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
      if (isTyping(document.activeElement)) return
      // an open menu, dialog or the drawer has the keys
      if (document.querySelector('[data-focus-trap]:not([data-shell-trap])')) return
      const s = shortcutFor(e.key)
      if (!s) return
      e.preventDefault()
      if (s === 'today') latest.current.onToday()
      else latest.current.onView(s)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
