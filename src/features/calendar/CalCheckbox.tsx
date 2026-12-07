// A checkbox row of the filter panel: 36 high, an 18x18 square box (filled with a dark check when ticked), an optional mark, the label and a hint at the end.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { CalIcon } from './CalIcon'
import cal from './calendar.module.css'
import styles from './CalCheckbox.module.css'

export type CalCheckboxProps = {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  /** A type mark or icon between the box and the label. */
  mark?: ReactNode
  /** Secondary text at the end ("S01E01–E04 as one", "faded"). */
  hint?: ReactNode
  /** A bubble shown on hover or focus (why it is disabled). */
  tip?: string
  /** Inline (beside the OR / AND pair): no full-width row. */
  inline?: boolean
  'data-calendar-chip'?: string
}

export function CalCheckbox({ label, checked, onChange, disabled, mark, hint, tip, inline, ...rest }: CalCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      aria-description={tip}
      data-focusable
      data-calendar-chip={rest['data-calendar-chip']}
      className={clsx(cal.interactive, styles.row, inline && styles.inline)}
      onClick={() => !disabled && onChange(!checked)}
    >
      <span className={clsx(styles.box, checked && styles.on)}>{checked && <CalIcon name="check" size={14} strokeWidth={3} />}</span>
      {mark}
      <span className={styles.label}>{label}</span>
      {hint != null && <span className={clsx(cal.secondary, styles.hint)}>{hint}</span>}
      {tip && (
        <span className={styles.tip} role="tooltip">
          {tip}
        </span>
      )}
    </button>
  )
}
