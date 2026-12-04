// A one-line text field in design D's look (40px, outlined, 4px corners); `mono` for paths and keys.
import clsx from 'clsx'
import { handleFieldExit } from './fieldExit'
import styles from './TextInput.module.css'

export type TextInputProps = {
  value: string
  onChange: (value: string) => void
  /** Accessible name. */
  label: string
  /** Largest width in px (default 240). */
  width?: number
  mono?: boolean
  placeholder?: string
  invalid?: boolean
  disabled?: boolean
  maxLength?: number
  type?: 'text' | 'password'
  autoComplete?: string
  autoFocus?: boolean
  className?: string
  name?: string
}

export function TextInput({ value, onChange, label, width = 240, mono, placeholder, invalid, disabled, maxLength, type = 'text', autoComplete = 'off', autoFocus, className, name }: TextInputProps) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => handleFieldExit(e, 'text')}
      aria-label={label}
      aria-invalid={invalid || undefined}
      placeholder={placeholder}
      disabled={disabled}
      maxLength={maxLength}
      autoComplete={autoComplete}
      autoFocus={autoFocus}
      name={name}
      spellCheck={false}
      dir="auto"
      data-focusable
      className={clsx(styles.input, mono && styles.mono, className)}
      style={{ width, maxWidth: '100%' }}
    />
  )
}
