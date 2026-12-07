// A filter chip (K-Tables: 36px, 4px corners, a tick when pressed) or a tab chip; `on` marks the chosen one, and it can be a button or a router link.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import styles from './Chip.module.css'

export type ChipProps = {
  children: ReactNode
  on?: boolean
  onClick?: () => void
  /** Renders a router link (tabs that are routes); `on` then sets aria-current. */
  to?: string
  disabled?: boolean
  className?: string
}

export function Chip({ children, on, onClick, to, disabled, className }: ChipProps) {
  const cls = clsx(styles.chip, on && styles.on, className)
  if (to != null) {
    return (
      <Link to={to} className={cls} aria-current={on ? 'page' : undefined} data-focusable>
        {children}
      </Link>
    )
  }
  return (
    <button
      type="button"
      className={cls}
      aria-pressed={on ?? false}
      aria-disabled={disabled || undefined}
      data-focusable
      onClick={() => !disabled && onClick?.()}
    >
      {on && (
        <svg className={styles.tick} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      )}
      {children}
    </button>
  )
}
