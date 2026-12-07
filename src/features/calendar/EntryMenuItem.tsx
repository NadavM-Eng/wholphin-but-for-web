// One action of the right-click menu: an icon and a label, disabled with its reason when it does not apply.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import cal from './calendar.module.css'
import styles from './EntryMenu.module.css'

export type EntryMenuItemProps = { icon: ReactNode; children: ReactNode; onClick: () => void; disabled?: boolean; id: string }

export function EntryMenuItem({ icon, children, onClick, disabled, id }: EntryMenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      data-focusable
      data-calendar-action={id}
      aria-disabled={disabled || undefined}
      className={clsx(cal.interactive, styles.item)}
      onClick={() => !disabled && onClick()}
    >
      <span className={styles.icon}>{icon}</span>
      {children}
    </button>
  )
}
