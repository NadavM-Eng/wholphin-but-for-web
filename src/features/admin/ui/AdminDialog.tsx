// Every admin dialog's frame (components sheet K-Dialogs): the dimmed page, an 8px-corner panel with a 1px line, the title on the start side with an optional icon and the close button at the end of its line, 480px wide (520-640 for forms with lists), the buttons on the end side; while something runs, Escape, the dim background and × do not close it. On a phone it fills the width and the buttons stack, main action on top.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../../../ui/overlays/Dialog'
import styles from './AdminDialog.module.css'
import { LineIcon, type LineIconName } from './LineIcon'

export type AdminDialogIcon = 'danger' | 'info' | 'error' | 'attention' | 'warn'
export type AdminDialogSize = 'normal' | 'form' | 'wide'

const ICON: Record<AdminDialogIcon, LineIconName> = { danger: 'warn', info: 'info', error: 'error', attention: 'warn', warn: 'warn' }

export interface AdminDialogProps {
  open: boolean
  onClose: () => void
  /** The title line; leave it out when the content draws its own heading (`label` then names the dialog). */
  title?: ReactNode
  label?: string
  icon?: AdminDialogIcon
  /** normal 480px, form 560px (forms with lists), wide 640px. */
  size?: AdminDialogSize
  /** Something is running: the dialog cannot be closed until it ends. */
  busy?: boolean
  /** The button row (quiet Cancel first, main action last). */
  buttons?: ReactNode
  children?: ReactNode
  initialFocus?: () => HTMLElement | null | undefined
  className?: string
  /** A marker for tests and the code map, e.g. `data-admin-rename-device`. */
  marker?: string
}

export function AdminDialog({ open, onClose, title, label, icon, size = 'normal', busy, buttons, children, initialFocus, className, marker }: AdminDialogProps) {
  const { t } = useTranslation()
  const close = () => {
    if (!busy) onClose()
  }
  const name = label ?? (typeof title === 'string' ? title : undefined)
  return (
    <Dialog open={open} onClose={close} variant="basic" label={name} dismissOnBackdrop={!busy} initialFocus={initialFocus} className={clsx(styles.panel, className)} style={{ background: 'var(--admin-dialog)' }}>
      <div className={styles.frame} data-size={size} data-admin-dialog={marker ?? ''} {...(marker ? { [`data-${marker}`]: '' } : null)}>
        {title != null && (
          <h2 className={styles.title} data-icon={icon}>
            {icon && (
              <span className={styles.icon} aria-hidden="true">
                <LineIcon name={ICON[icon]} size={20} />
              </span>
            )}
            <span className={styles.titleText} dir="auto">
              {title}
            </span>
          </h2>
        )}
        {children}
        {buttons && (
          <div className={styles.buttons} data-admin-dialog-buttons>
            {buttons}
          </div>
        )}
        {/* last in the tab order: focus starts on the first field or button */}
        <button type="button" className={styles.close} aria-label={t('web_admin_close')} onClick={close} disabled={busy} data-tip={t('web_admin_close')} data-admin-dialog-close>
          <LineIcon name="close" size={20} />
        </button>
      </div>
    </Dialog>
  )
}
