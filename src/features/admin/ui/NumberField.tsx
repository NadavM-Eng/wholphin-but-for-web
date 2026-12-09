// A one-line number field (40px) with an optional unit; it keeps what is typed and hands out a number or null.
import clsx from 'clsx'
import { useState } from 'react'
import { handleFieldExit } from './fieldExit'
import styles from './NumberField.module.css'
import { clampNumber, isPartialNumber, parseNumber } from './numberParse'

export type NumberFieldProps = {
  /** null = empty. */
  value: number | null
  /** Called with each valid number while typing and with the clamped number on blur; null when emptied. */
  onChange: (value: number | null) => void
  /** Accessible name. */
  label: string
  min?: number
  max?: number
  /** Whole numbers only. */
  integer?: boolean
  /** Text after the field ("seconds", "Mbit/s"). */
  unit?: string
  /** Largest width in px: 160 (default), 260 or 360. */
  width?: 160 | 260 | 360
  disabled?: boolean
  invalid?: boolean
  placeholder?: string
  className?: string
}

export function NumberField({
  value,
  onChange,
  label,
  min,
  max,
  integer,
  unit,
  width = 160,
  disabled,
  invalid,
  placeholder,
  className,
}: NumberFieldProps) {
  const rules = { min, max, integer }
  const shown = value == null ? '' : String(value)
  // While focused the typed text is kept as typed ("1." must survive); otherwise it follows the value.
  const [draft, setDraft] = useState<string | null>(null)
  const text = draft ?? shown

  return (
    <span className={clsx(styles.wrap, className)} style={{ maxWidth: width }}>
      <input
        type="text"
        inputMode={integer ? 'numeric' : 'decimal'}
        // a number reads left to right in every language ("-1" not "1-"); the box still aligns to the page's start
        dir="ltr"
        value={text}
        aria-label={label}
        aria-invalid={invalid || undefined}
        placeholder={placeholder}
        disabled={disabled}
        data-focusable
        className={styles.input}
        onChange={(e) => {
          const t = e.target.value
          if (!isPartialNumber(t, rules)) return
          setDraft(t)
          const n = parseNumber(t, rules)
          if (n != null || t.trim() === '') onChange(n)
        }}
        onBlur={() => {
          const n = parseNumber(text, rules)
          setDraft(null)
          if (n != null) {
            const c = clampNumber(n, rules)
            if (c !== value) onChange(c)
          }
        }}
        onKeyDown={(e) => handleFieldExit(e, 'text')}
      />
      {unit && <span className={styles.unit}>{unit}</span>}
    </span>
  )
}
