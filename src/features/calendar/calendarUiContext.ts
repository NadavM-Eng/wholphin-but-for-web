// What every calendar view reaches through context: the shared clock and locale, request state, and the actions that open the details, the right-click menu, the hover bubble and the day list.
import { createContext, useContext } from 'react'
import type { CalendarDay, CalendarEntry } from './types'
import type { EntryActions } from './useEntryActions'

/** The hover bubble shows after this long on a line and hides this long after leaving it (spec). */
export const BUBBLE_IN_MS = 400
export const BUBBLE_OUT_MS = 100

export type MenuAnchor = HTMLElement | { x: number; y: number }

export interface CalendarUi {
  locale: string
  /** Now (ms), refreshed every minute: "Late", the Day view's now line, "aired 4 hours ago". */
  now: number
  /** Local midnight of today. */
  today: Date
  /** Phone layout (< 700 wide): no bubble, sheets instead of pop-ups. */
  phone: boolean
  /** The person's own requests, when Seerr is linked. */
  requested: ReadonlySet<string> | undefined
  openDetails: (entry: CalendarEntry) => void
  openMenu: (entry: CalendarEntry, anchor: MenuAnchor) => void
  /** Hover or keyboard focus on an entry: the bubble shows after 400 ms. */
  hoverEntry: (entry: CalendarEntry, el: HTMLElement) => void
  /** Leaving it: the bubble hides 100 ms later. */
  leaveEntry: () => void
  /** "N more": the whole day under the cell. */
  openDayList: (day: CalendarDay, anchor: HTMLElement) => void
  /** Day view of a day (the day number in Month, "Open in Day view"). */
  openDayView: (day: string) => void
  actions: EntryActions
}

export const CalendarUiContext = createContext<CalendarUi | null>(null)

export function useCalendarUi(): CalendarUi {
  const ui = useContext(CalendarUiContext)
  if (!ui) throw new Error('useCalendarUi() outside the calendar page')
  return ui
}
