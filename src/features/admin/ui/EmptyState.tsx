// A panel's centred state (components sheet K-Tables "Panel states"): an icon, a title, a quiet line and an optional action, for "nothing yet", "filters hide everything" and "could not load".
import clsx from 'clsx'
import type { ReactNode } from 'react'
import styles from './EmptyState.module.css'

const ICONS = {
  /** Nothing here: an empty tray (a neutral state, not a sad face: audit F19). */
  empty: <path d="M3 13h5l1.5 2.5h5L16 13h5M5.5 5h13L21 13v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5z" />,
  play: <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM10 8.5v7l5.5-3.5z" />,
  search: <path d="M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20" />,
  error: <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM9 9l6 6M15 9l-6 6" />,
  clock: <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 7v5l3 2" />,
  blocked: <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM5.6 5.6l12.8 12.8" />,
  info: <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 11v5M12 8v.5" />,
} as const

export type EmptyStateIcon = keyof typeof ICONS

export type EmptyStateProps = {
  title: string
  hint?: ReactNode
  /** Optional button or link shown under the text (Clear filters, Retry). */
  action?: ReactNode
  /** The 32px picture above the title; `error` also turns it red and makes the block an alert. */
  icon?: EmptyStateIcon
  className?: string
}

export function EmptyState({ title, hint, action, icon, className }: EmptyStateProps) {
  const failed = icon === 'error'
  return (
    <div className={clsx(styles.empty, className)} role={failed ? 'alert' : undefined} data-admin-empty>
      {icon && (
        <svg className={clsx(styles.icon, failed && styles.iconError)} viewBox="0 0 24 24" aria-hidden="true">
          {ICONS[icon]}
        </svg>
      )}
      <span className={styles.title}>{title}</span>
      {hint && <span className={styles.hint}>{hint}</span>}
      {action}
    </div>
  )
}
