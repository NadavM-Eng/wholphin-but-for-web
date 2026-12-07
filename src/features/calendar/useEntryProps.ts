// The props every calendar entry element gets: click or Enter opens the details, right-click / Shift+F10 / the Menu key / a touch long-press opens the menu, hover and keyboard focus drive the bubble.
import type { FocusEvent, KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import { useLongPress } from '../../ui'
import { contextMenuPoint } from '../../ui/lib/contextMenu'
import { useCalendarUi } from './calendarUiContext'
import type { CalendarEntry } from './types'

export interface EntryProps {
  role: 'button'
  tabIndex: 0
  'data-focusable': true
  'data-calendar-entry': string
  onClick: (e: MouseEvent<HTMLElement>) => void
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void
  onContextMenu: ((e: MouseEvent<HTMLElement>) => void) | undefined
  onPointerDown: (e: PointerEvent<HTMLElement>) => void
  onPointerMove: (e: PointerEvent<HTMLElement>) => void
  onPointerUp: () => void
  onPointerCancel: () => void
  onPointerEnter: (e: PointerEvent<HTMLElement>) => void
  onPointerLeave: () => void
  onFocus: (e: FocusEvent<HTMLElement>) => void
  onBlur: () => void
}

/** `onActivate` replaces "open the details" (a collapsed group opens or closes instead). */
export function useEntryProps(entry: CalendarEntry, onActivate?: () => void): EntryProps {
  const ui = useCalendarUi()
  const long = useLongPress((el) => ui.openMenu(entry, el))
  const activate = onActivate ?? (() => ui.openDetails(entry))
  return {
    role: 'button',
    tabIndex: 0,
    'data-focusable': true,
    'data-calendar-entry': entry.key,
    onClick: (e) => {
      e.stopPropagation()
      ui.leaveEntry()
      activate()
    },
    onKeyDown: (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        ui.leaveEntry()
        activate()
      } else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
        e.preventDefault()
        ui.leaveEntry()
        ui.openMenu(entry, e.currentTarget)
      }
    },
    onContextMenu: long.wrapContextMenu((e: MouseEvent<HTMLElement>) => {
      e.preventDefault()
      ui.leaveEntry()
      ui.openMenu(entry, contextMenuPoint(e) ?? e.currentTarget)
    }),
    onPointerDown: long.onPointerDown,
    onPointerMove: long.onPointerMove,
    onPointerUp: long.onPointerUp,
    onPointerCancel: long.onPointerCancel,
    onPointerEnter: (e) => {
      if (e.pointerType === 'mouse') ui.hoverEntry(entry, e.currentTarget)
    },
    onPointerLeave: () => ui.leaveEntry(),
    onFocus: (e) => {
      if (e.currentTarget.matches(':focus-visible')) ui.hoverEntry(entry, e.currentTarget)
    },
    onBlur: () => ui.leaveEntry(),
  }
}
