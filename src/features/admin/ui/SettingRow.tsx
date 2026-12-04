// One setting: label and help on the start side, its control on the end side; or a link row that opens something.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import styles from './SettingRow.module.css'

export type SettingRowProps = {
  label: ReactNode
  help?: ReactNode
  /** Shown beside the label, e.g. the "Needs restart" badge. */
  badge?: ReactNode
  /** The control or controls; several go on one line at one height. */
  children?: ReactNode
  /** A row that only opens something: a router link with a chevron at the end. */
  to?: string
  /** Shows the small "Saved" note after a short page saved this row. */
  saved?: boolean
  /** An error line under the row. */
  error?: string | null
  /** `label` (default) makes a click on the text reach the single control; `div` for a row with several buttons. */
  as?: 'label' | 'div'
  className?: string
}

export function SettingRow({ label, help, badge, children, to, saved, error, as = 'label', className }: SettingRowProps) {
  const { t } = useTranslation()
  const text = (
    <span className={styles.text}>
      <span className={styles.labelLine}>
        <span className={styles.label}>{label}</span>
        {badge}
      </span>
      {help && <span className={styles.help}>{help}</span>}
    </span>
  )
  if (to != null) {
    return (
      <Link to={to} className={clsx(styles.row, styles.link, className)} data-focusable>
        {text}
        {children}
        <span className={styles.chevron} aria-hidden />
      </Link>
    )
  }
  const Tag = as
  return (
    <div className={styles.wrap}>
      <Tag className={clsx(styles.row, className)}>
        {text}
        {(children != null || saved) && (
          <span className={styles.controls}>
            {saved && (
              <span className={styles.saved} role="status">
                {t('web_admin_kit_saved')}
              </span>
            )}
            {children}
          </span>
        )}
      </Tag>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
