// A list the user reorders with up and down buttons only (no dragging), for example metadata fetcher priority.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AdminButton } from './AdminButton'
import { moveItem } from './listOps'
import styles from './OrderedList.module.css'

export type OrderedItem = {
  id: string
  label: string
  /** Quiet text after the label. */
  detail?: string
  /** Anything extra at the end of the row (a switch, a badge). */
  extra?: ReactNode
}

export type OrderedListProps = {
  items: readonly OrderedItem[]
  /** Called with the ids in their new order. */
  onChange: (ids: string[]) => void
  /** Accessible name of the list. */
  label: string
  disabled?: boolean
  className?: string
}

export function OrderedList({ items, onChange, label, disabled, className }: OrderedListProps) {
  const { t } = useTranslation()
  const ids = items.map((i) => i.id)
  const move = (index: number, delta: number) => onChange(moveItem(ids, index, delta))
  return (
    <ol className={clsx(styles.list, className)} aria-label={label}>
      {items.map((item, i) => (
        <li key={item.id} className={styles.item}>
          <span className={styles.text}>
            <span className={styles.label}>{item.label}</span>
            {item.detail && <span className={styles.detail}>{item.detail}</span>}
          </span>
          {item.extra}
          <AdminButton
            kind="outline"
            icon
            label={t('web_admin_kit_move_up', { p1: item.label })}
            disabled={disabled || i === 0}
            onClick={() => move(i, -1)}
          >
            <span className={clsx(styles.arrow, styles.up)} aria-hidden />
          </AdminButton>
          <AdminButton
            kind="outline"
            icon
            label={t('web_admin_kit_move_down', { p1: item.label })}
            disabled={disabled || i === items.length - 1}
            onClick={() => move(i, 1)}
          >
            <span className={clsx(styles.arrow, styles.down)} aria-hidden />
          </AdminButton>
        </li>
      ))}
    </ol>
  )
}
