// The admin panel's button (default, primary, danger, outline, and the quiet text kinds; 44px high, no scale on focus), as a button or a link.
import clsx from 'clsx'
import type { CSSProperties, MouseEvent, ReactNode, Ref } from 'react'
import { Link } from 'react-router'
import styles from './AdminButton.module.css'

/** `text`, `textMuted`, `textDanger`: quiet text buttons (no fill, 8px corners), the admin Overview's look. */
export type AdminButtonKind = 'default' | 'primary' | 'danger' | 'outline' | 'text' | 'textMuted' | 'textDanger'

export type AdminButtonProps = {
  children?: ReactNode
  kind?: AdminButtonKind
  onClick?: (e: MouseEvent<HTMLElement>) => void
  /** Renders a router link instead of a button. */
  to?: string
  /** Renders a plain link (an address outside the router). */
  href?: string
  /** Icon-only: square 44px; `label` is then the accessible name. */
  icon?: boolean
  label?: string
  title?: string
  /** Stays focusable (like the app's Button): sets aria-disabled and swallows clicks. */
  disabled?: boolean
  type?: 'button' | 'submit'
  className?: string
  style?: CSSProperties
  ref?: Ref<HTMLElement>
  [key: `data-${string}`]: string | number | boolean | undefined
}

export function AdminButton({
  children,
  kind = 'default',
  onClick,
  to,
  href,
  icon,
  label,
  title,
  disabled,
  type = 'button',
  className,
  style,
  ref,
  ...rest
}: AdminButtonProps) {
  const data = Object.fromEntries(Object.entries(rest).filter(([k]) => k.startsWith('data-')))
  const common = {
    ...data,
    className: clsx(styles.button, styles[kind], icon && styles.icon, className),
    style,
    title,
    'aria-label': label,
    'aria-disabled': disabled || undefined,
    'data-focusable': true,
    onClick: (e: MouseEvent<HTMLElement>) => {
      if (disabled) {
        e.preventDefault()
        return
      }
      onClick?.(e)
    },
  }
  if (to != null && !disabled) {
    return (
      <Link {...common} to={to} ref={ref as Ref<HTMLAnchorElement>}>
        {children}
      </Link>
    )
  }
  if (href != null && !disabled) {
    return (
      <a {...common} href={href} ref={ref as Ref<HTMLAnchorElement>}>
        {children}
      </a>
    )
  }
  return (
    <button {...common} type={type} ref={ref as Ref<HTMLButtonElement>}>
      {children}
    </button>
  )
}
