// The Calendar's square button: outlined (default), filled (Play and the main action of a message), icon-only, borderless icon (Close) or a text link.
import clsx from 'clsx'
import type { MouseEvent, ReactNode, Ref } from 'react'
import cal from './calendar.module.css'
import styles from './CalButton.module.css'

export type CalButtonVariant = 'outline' | 'filled' | 'icon' | 'bare' | 'link'

export type CalButtonProps = {
  children?: ReactNode
  /** An icon before the label (16) or the only content of an icon button (20). */
  icon?: ReactNode
  variant?: CalButtonVariant
  /** 40 high (default), 36 (the filter panel's OR / AND), 32 (in notices and pop-up heads), 48 (phone sheets). */
  size?: 32 | 36 | 40 | 48
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
  disabled?: boolean
  /** Its pop-up is up: keeps the hover look. */
  open?: boolean
  /** Accessible name (required for icon-only buttons). */
  label?: string
  title?: string
  className?: string
  fullWidth?: boolean
  ref?: Ref<HTMLButtonElement>
  'aria-haspopup'?: 'menu' | 'dialog' | 'listbox'
  'aria-pressed'?: boolean
  'aria-describedby'?: string
} & { [key: `data-${string}`]: string | number | boolean | undefined }

export function CalButton({
  children,
  icon,
  variant = 'outline',
  size = 40,
  onClick,
  disabled,
  open,
  label,
  title,
  className,
  fullWidth,
  ref,
  ...rest
}: CalButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      data-focusable
      aria-label={label}
      title={title}
      aria-disabled={disabled || undefined}
      aria-expanded={rest['aria-haspopup'] ? !!open : undefined}
      data-open={open || undefined}
      className={clsx(cal.interactive, styles.button, styles[variant], styles[`h${size}`], fullWidth && styles.full, className)}
      onClick={(e) => {
        if (disabled) {
          e.preventDefault()
          return
        }
        onClick?.(e)
      }}
      {...rest}
    >
      {icon}
      {children != null && <span className={styles.label}>{children}</span>}
    </button>
  )
}
