// What a Settings row frame hands to the row inside it: the mark after the title, the line added to the summary, and the row's menu.
import { createContext, useContext, type ReactNode } from 'react'
import type { MenuPoint } from '../../ui/lib/contextMenu'

export interface PrefRowExtras {
  /** shown after the row's title */
  mark: ReactNode
  /** shown after the row's summary ("· only on this device") */
  summarySuffix?: ReactNode
  /** the row's menu: at the pointer for a right-click, else the centered list (keyboard, touch, the "more" button) */
  openMenu?: (point: MenuPoint | null) => void
}

export const PrefRowContext = createContext<PrefRowExtras | null>(null)

export function usePrefRowExtras(): PrefRowExtras | null {
  return useContext(PrefRowContext)
}
