// A quiet "Nothing here yet" block for an empty list, with an optional hint and action.
import type { ReactNode } from 'react'
import styles from './EmptyState.module.css'

export type EmptyStateProps = {
  title: string
  hint?: string
  /** Optional button or link shown under the text. */
  action?: ReactNode
}

export function EmptyState({ title, hint, action }: EmptyStateProps) {
  return (
    <div className={styles.empty}>
      <span className={styles.title}>{title}</span>
      {hint && <span className={styles.hint}>{hint}</span>}
      {action}
    </div>
  )
}
