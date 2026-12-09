// The code field of the sign-in request card: one real input (typing, paste) under six boxes that show the digits 3 + 3, always left to right (designer, boards QP-States and QP-Rtl-Phone-Typing).
import clsx from 'clsx'
import { useState, type Ref } from 'react'
import styles from './QcCodeField.module.css'

export const QC_CODE_LENGTH = 6

export type QcCodeFieldProps = {
  /** Digits only, at most six. */
  value: string
  onChange: (digits: string) => void
  /** Enter. */
  onSubmit: () => void
  /** The accessible name (the boxes themselves are hidden from screen readers; the input carries the value). */
  label: string
  invalid?: boolean
  disabled?: boolean
  ref?: Ref<HTMLInputElement>
}

/**
 * No `maxlength`: it would cut a pasted "482 913" to five digits before the separators could be dropped; the value is
 * cut to six digits here instead. The input lies over the boxes, invisible, so a tap anywhere on them focuses it.
 */
export function QcCodeField({ value, onChange, onSubmit, label, invalid = false, disabled = false, ref }: QcCodeFieldProps) {
  const [focused, setFocused] = useState(false)
  // everything selected (after a wrong code): the next digit replaces them all
  const [selected, setSelected] = useState(false)
  const track = (el: HTMLInputElement) => setSelected(el.value.length > 0 && el.selectionStart === 0 && el.selectionEnd === el.value.length)
  const current = Math.min(value.length, QC_CODE_LENGTH - 1)
  return (
    // the row is left to right too, so the boxes start at the left in Hebrew as well (designer, board QP-Rtl-Phone-Typing)
    <div className={styles.row} dir="ltr">
      <div className={clsx(styles.field, invalid && styles.bad)} dir="ltr" data-qc-code>
        <input
          ref={ref}
          className={styles.input}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, QC_CODE_LENGTH))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              onSubmit()
            }
          }}
          onSelect={(e) => track(e.currentTarget)}
          onFocus={(e) => {
            setFocused(true)
            track(e.currentTarget)
          }}
          onBlur={() => {
            setFocused(false)
            setSelected(false)
          }}
          name="qc-request-code"
          inputMode="numeric"
          pattern="[0-9]*"
          // the code is read off the screen in front of the person and typed, never suggested (security review 7, Q12)
          autoComplete="off"
          enterKeyHint="done"
          spellCheck={false}
          dir="ltr"
          aria-label={label}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          data-focusable
        />
        <div className={styles.slots} aria-hidden="true">
          {Array.from({ length: QC_CODE_LENGTH }, (_, i) => {
            const digit = value[i]
            return (
              <span
                key={i}
                className={clsx(styles.slot, focused && !selected && i === current && styles.current, selected && digit != null && styles.selected)}
                data-qc-code-slot={digit ?? ''}
              >
                {digit ?? <span className={styles.empty}>–</span>}
              </span>
            )
          })}
        </div>
      </div>
    </div>
  )
}
