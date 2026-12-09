// The quiet link at a panel head's end ("All tasks", "All plays", "All sign-ins"): one look on every page; nothing while the page it leads to is not shipped.
import type { ReactNode } from 'react'
import { AdminButton } from './AdminButton'
import styles from './PanelLink.module.css'

export function PanelLink({ to, children }: { to: string | null; children: ReactNode }) {
  if (!to) return null
  return (
    <AdminButton kind="text" to={to} className={styles.link}>
      {children}
    </AdminButton>
  )
}
