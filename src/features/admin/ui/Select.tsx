// The admin panel's one dropdown: a native select with the kit's arrow and room for it at the inline end.
import clsx from 'clsx'
import type { CSSProperties } from 'react'
import { handleFieldExit } from './fieldExit'
import styles from './Select.module.css'

export type SelectOption = { value: string; label: string; disabled?: boolean }

export type SelectProps = {
  value: string
  onChange: (value: string) => void
  options: readonly SelectOption[]
  /** Accessible name. */
  label: string
  /** Largest width in px: 160, 260 (default) or 360. */
  width?: 160 | 260 | 360
  disabled?: boolean
  name?: string
  className?: string
  style?: CSSProperties
}

export function Select({ value, onChange, options, label, width = 260, disabled, name, className, style }: SelectProps) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => handleFieldExit(e, 'choice')}
      aria-label={label}
      disabled={disabled}
      name={name}
      data-focusable
      className={clsx(styles.select, className)}
      style={{ maxWidth: width, ...style }}
    >
      {/* a value listed twice (the server's cultures repeat some codes) shows once, the first label wins */}
      {options.filter((o, i) => options.findIndex((x) => x.value === o.value) === i).map((o) => (
        <option key={o.value} value={o.value} disabled={o.disabled}>
          {o.label}
        </option>
      ))}
    </select>
  )
}
