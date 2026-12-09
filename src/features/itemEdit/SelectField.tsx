// A labelled drop-down of the editor (a native select dressed in the app's colours; the list opens dark).
import { useId } from 'react'
import styles from './ItemEdit.module.css'

export interface SelectOption {
  value: string
  label: string
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  emptyLabel,
  className,
  hideLabel,
}: {
  label: string
  value: string
  options: readonly SelectOption[]
  onChange: (value: string) => void
  /** Label of the "nothing chosen" entry; leave out when a value is always required. */
  emptyLabel?: string
  className?: string
  /** Keep the label for screen readers only (rows where the neighbouring fields have none). */
  hideLabel?: boolean
}) {
  const id = useId()
  const known = options.some((o) => o.value === value)
  return (
    <div className={className ?? styles.field}>
      {!hideLabel && (
        <label className={styles.label} htmlFor={id}>
          {label}
        </label>
      )}
      <select id={id} aria-label={hideLabel ? label : undefined} className={styles.input} value={value} data-focusable onChange={(e) => onChange(e.target.value)}>
        {emptyLabel != null && <option value="">{emptyLabel}</option>}
        {!known && value !== '' && <option value={value}>{value}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}
