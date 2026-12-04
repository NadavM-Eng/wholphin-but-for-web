// A risky action at the end of a page (design D): a red-edged strip with what it does, and a quiet red button that asks first.
import type { ReactNode } from 'react'
import { AdminButton } from './AdminButton'
import styles from './DangerStrip.module.css'

export type DangerStripProps = {
  title: string
  body: ReactNode
  action: string
  onAction: () => void
  disabled?: boolean
  /** Why the button is disabled ("You cannot delete yourself"). */
  disabledReason?: string
  name: string
}

export function DangerStrip({ title, body, action, onAction, disabled, disabledReason, name }: DangerStripProps) {
  return (
    <section className={styles.strip} data-admin-danger={name} aria-label={title}>
      <span className={styles.text}>
        <span className={styles.title}>{title}</span>
        <span className={styles.body}>{disabled && disabledReason ? disabledReason : body}</span>
      </span>
      <AdminButton kind="textDanger" onClick={onAction} disabled={disabled} className={styles.button}>
        {action}
      </AdminButton>
    </section>
  )
}
