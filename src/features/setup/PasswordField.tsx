// A labelled password box with a show/hide button, for choosing a new password (autocomplete new-password, so phones offer to save it).
import { useId, useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { CalButton } from '../calendar/CalButton'
import f from './formFields.module.css'
import { SignInIcon } from './SignInIcon'

export type PasswordFieldProps = {
  label: string
  value: string
  onChange: (value: string) => void
  hint?: string | null
  error?: string | null
  name?: string
  ref?: Ref<HTMLInputElement>
  onEnter?: () => void
}

export function PasswordField({ label, value, onChange, hint, error, name = 'new-password', ref, onEnter }: PasswordFieldProps) {
  const { t } = useTranslation()
  const id = useId()
  const [shown, setShown] = useState(false)
  return (
    <div className={f.group}>
      <label className={f.label} htmlFor={id}>
        {label}
      </label>
      <span className={f.field} data-invalid={error ? '' : undefined}>
        <input
          ref={ref}
          id={id}
          name={name}
          type={shown ? 'text' : 'password'}
          autoComplete="new-password"
          autoCapitalize="none"
          spellCheck={false}
          dir="ltr"
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-note` : undefined}
          data-focusable
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onEnter) {
              e.preventDefault()
              onEnter()
            }
          }}
        />
        <CalButton
          variant="bare"
          label={shown ? t('web_login_hide_password') : t('web_login_show_password')}
          aria-pressed={shown}
          icon={<SignInIcon name={shown ? 'eyeOff' : 'eye'} size={18} />}
          onClick={() => setShown((s) => !s)}
        />
      </span>
      {error ? (
        <span className={f.error} id={`${id}-note`} role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className={f.hint} id={`${id}-note`}>
          {hint}
        </span>
      ) : null}
    </div>
  )
}
