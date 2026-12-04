// One toolbar row: search, then filters, then the page's main action last, all on one 44px line.
import type { ReactNode } from 'react'
import styles from './Toolbar.module.css'

export type ToolbarProps = {
  /** The search field (grows up to 360px). */
  search?: ReactNode
  /** Filters: chips or selects. */
  children?: ReactNode
  /** The main action; sits last at the inline end (first on a phone). */
  action?: ReactNode
  /** Accessible name of the toolbar. */
  label?: string
}

export function Toolbar({ search, children, action, label }: ToolbarProps) {
  return (
    <div role="toolbar" aria-label={label} className={styles.toolbar}>
      {search != null && <div className={styles.search}>{search}</div>}
      {children}
      {action != null && <div className={styles.action}>{action}</div>}
    </div>
  )
}
