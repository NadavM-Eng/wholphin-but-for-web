// A wrapping list of labelled checkboxes that edits a set of chosen values.
import clsx from 'clsx'
import { toggleValue } from './listOps'
import styles from './CheckList.module.css'

export type CheckItem = { value: string; label: string; disabled?: boolean }

export type CheckListProps = {
  items: readonly CheckItem[]
  /** The chosen values. */
  value: readonly string[]
  onChange: (value: string[]) => void
  /** Accessible name of the group. */
  label: string
  /** One per line instead of side by side. */
  column?: boolean
  className?: string
}

export function CheckList({ items, value, onChange, label, column, className }: CheckListProps) {
  return (
    <div role="group" aria-label={label} className={clsx(styles.list, column && styles.column, className)}>
      {items.map((item) => (
        <label key={item.value} className={styles.item}>
          <input
            type="checkbox"
            checked={value.includes(item.value)}
            disabled={item.disabled}
            data-focusable
            className={styles.box}
            onChange={(e) => onChange(toggleValue(value, item.value, e.target.checked))}
          />
          <span className={styles.text}>{item.label}</span>
        </label>
      ))}
    </div>
  )
}
