// A filter or tab chip (36px pill); `on` marks the chosen one, and it can be a button or a router link.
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
      {children}
    </button>
  )
}
