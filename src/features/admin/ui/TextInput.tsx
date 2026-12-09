// A one-line text field in design D's look (40px, outlined, 4px corners); `mono` for paths and keys; search fields get our own clear button once something is typed.
import clsx from 'clsx'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { handleFieldExit } from './fieldExit'
import styles from './TextInput.module.css'

export type TextInputProps = {
  value: string
  onChange: (value: string) => void
  /** Accessible name. */
  label: string
  /** Largest width in px (default 240), or 'full' for the parent's whole width. */
  width?: number | 'full'
  mono?: boolean
  placeholder?: string
  invalid?: boolean
  disabled?: boolean
  readOnly?: boolean
  maxLength?: number
  type?: 'text' | 'password'
  autoComplete?: string
  autoFocus?: boolean
  className?: string
  name?: string
  id?: string
  /** A clear button at the end while there is text (K-Controls "search · typing"); on by default for name="search". */
  clearable?: boolean
  /** A quiet unit inside the field at its end ("px"), as the number field has. */
  unit?: string
  [key: `data-${string}`]: string | number | boolean | undefined
}

export function TextInput({
  value,
  onChange,
  label,
  width = 240,
  mono,
  placeholder,
  invalid,
  disabled,
  readOnly,
  maxLength,
  type = 'text',
  autoComplete = 'off',
  autoFocus,
  className,
  name,
  id,
  clearable = name === 'search',
  unit,
  ...rest
}: TextInputProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLInputElement>(null)
  // a password field has an eye button that shows what was typed (board S-Overview-Users)
  const password = type === 'password'
  const [shown, setShown] = useState(false)
  const wrapped = clearable || password || !!unit
  const data = Object.fromEntries(Object.entries(rest).filter(([k]) => k.startsWith('data-')))
  const size = { width: width === 'full' ? '100%' : width, maxWidth: '100%' }
  const input = (
    <input
      {...data}
      ref={ref}
      id={id}
      type={password && shown ? 'text' : type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => handleFieldExit(e, 'text')}
      aria-label={label}
      aria-invalid={invalid || undefined}
      placeholder={placeholder}
      disabled={disabled}
      readOnly={readOnly}
      maxLength={maxLength}
      autoComplete={autoComplete}
      autoFocus={autoFocus}
      name={name}
      spellCheck={false}
      // what was typed takes its own direction; an empty field keeps the page's, so its placeholder sits by the search icon (audit F24)
      dir={value ? 'auto' : undefined}
      data-focusable
      className={clsx(styles.input, mono && styles.mono, wrapped && styles.withClear, className)}
      style={wrapped ? undefined : size}
    />
  )
  if (!wrapped) return input
  return (
    <span className={styles.clearWrap} style={size}>
      {input}
      {password && (
        <button
          type="button"
          className={styles.clear}
          aria-label={t(shown ? 'web_admin_kit_hide_password' : 'web_admin_kit_show_password')}
          aria-pressed={shown}
          data-tip={t(shown ? 'web_admin_kit_hide_password' : 'web_admin_kit_show_password')}
          onClick={() => setShown((v) => !v)}
          disabled={disabled}
          data-admin-reveal-password
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
            <circle cx="12" cy="12" r="3" />
            {shown && <path d="M4 4l16 16" />}
          </svg>
        </button>
      )}
      {unit && (
        <span className={styles.unit} aria-hidden="true">
          {unit}
        </span>
      )}
      {clearable && value !== '' && !disabled && !readOnly && (
        <button
          type="button"
          className={styles.clear}
          aria-label={t('web_admin_kit_clear_text')}
          onClick={() => {
            onChange('')
            ref.current?.focus()
          }}
          data-focusable
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 7l10 10M17 7L7 17" />
          </svg>
        </button>
      )}
    </span>
  )
}
