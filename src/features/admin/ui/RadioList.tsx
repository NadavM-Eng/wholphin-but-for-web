// A column of radio choices in the admin look (components sheet K-Controls: an 18px ring, the chosen one filled, hover lights a band around the row, keyboard focus rings the mark); arrow keys move between them as native radios do.
import { useId } from 'react'
import styles from './RadioList.module.css'

export type RadioItem = { value: string; label: string; disabled?: boolean }

export function RadioList({ items, value, onChange, label, name }: { items: readonly RadioItem[]; value: string; onChange: (value: string) => void; label: string; name?: string }) {
  const id = useId()
  return (
    <div role="radiogroup" aria-label={label} className={styles.list}>
      {items.map((item) => (
        <label key={item.value} className={styles.item} data-disabled={item.disabled || undefined}>
          <input
            type="radio"
            name={name ?? id}
            value={item.value}
            checked={value === item.value}
            disabled={item.disabled}
            className={styles.input}
            onChange={() => onChange(item.value)}
            data-focusable
            data-admin-radio={item.value}
          />
          <span className={styles.ring} aria-hidden="true" />
          <span className={styles.text}>{item.label}</span>
        </label>
      ))}
    </div>
  )
}
