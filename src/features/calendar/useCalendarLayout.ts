// Which layout the calendar uses at the current window width: phone below 700, the narrower desktop (3 lines per cell, no third Week line) below 1100.
import { useSyncExternalStore } from 'react'

const PHONE = '(max-width: 699.98px)'
const NARROW = '(max-width: 1099.98px)'

function subscribe(cb: () => void) {
  const a = window.matchMedia(PHONE)
  const b = window.matchMedia(NARROW)
  a.addEventListener('change', cb)
  b.addEventListener('change', cb)
  return () => {
    a.removeEventListener('change', cb)
    b.removeEventListener('change', cb)
  }
}

export type CalendarLayout = 'phone' | 'narrow' | 'wide'

export function useCalendarLayout(): CalendarLayout {
  return useSyncExternalStore(
    subscribe,
    () => (window.matchMedia(PHONE).matches ? 'phone' : window.matchMedia(NARROW).matches ? 'narrow' : 'wide'),
    () => 'wide',
  )
}
