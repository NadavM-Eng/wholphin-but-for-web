// The admin panel's button (default, primary, danger, outline, and the quiet text kinds; 40px high, a ring on keyboard focus, a spinner while loading), as a button or a link.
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
  /** Icon-only: a 40px circle; `label` is then the accessible name. */
  icon?: boolean
  label?: string
  title?: string
  /** Stays focusable (like the app's Button): sets aria-disabled and swallows clicks. */
  disabled?: boolean
  /** Work in progress: a spinner before the label, aria-busy, and clicks swallowed like `disabled` (not faded). */
  loading?: boolean
  type?: 'button' | 'submit'
  className?: string
  style?: CSSProperties
  ref?: Ref<HTMLElement>
  [key: `data-${string}`]: string | number | boolean | undefined
  /** Extra ARIA state (aria-haspopup, aria-expanded…); `label` stays the name. */
  [key: `aria-${string}`]: string | number | boolean | undefined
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
  loading,
  type = 'button',
  className,
  style,
  ref,
  ...rest
}: AdminButtonProps) {
  const data = Object.fromEntries(Object.entries(rest).filter(([k]) => k.startsWith('data-') || k.startsWith('aria-')))
  const common = {
    ...data,
    className: clsx(styles.button, styles[kind], icon && styles.icon, className),
    style,
    // our tooltip (TipLayer), never the browser's title bubble
    'data-tip': title,
    'aria-label': label,
    'aria-disabled': disabled || undefined,
    'aria-busy': loading || undefined,
    'data-focusable': true,
    // lets a container line up text buttons (a panel head ends them on one edge)
    'data-admin-button': kind,
    onClick: (e: MouseEvent<HTMLElement>) => {
      if (disabled || loading) {
        e.preventDefault()
        return
      }
      onClick?.(e)
    },
  }
  const content = loading ? (
    <>
      <svg className={styles.spinner} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M21 12a9 9 0 0 0-9-9" />
      </svg>
      {!icon && children}
    </>
  ) : (
    children
  )
  if (to != null && !disabled) {
    return (
      <Link {...common} to={to} ref={ref as Ref<HTMLAnchorElement>}>
        {content}
      </Link>
    )
  }
  if (href != null && !disabled) {
    return (
      <a {...common} href={href} ref={ref as Ref<HTMLAnchorElement>}>
        {content}
      </a>
    )
  }
  return (
    <button {...common} type={type} ref={ref as Ref<HTMLButtonElement>}>
      {content}
    </button>
  )
}
