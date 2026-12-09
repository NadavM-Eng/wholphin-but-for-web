// The password panel that opens under a person's row on "Who's watching?" (or under "Another account", with a name field too): password with show/hide, Stay signed in, Sign in and Back.
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { loginWithPassword, SessionError, type SavedServer } from '../../api/session'
import { nav } from '../../app/nav'
import { toast } from '../../app/toast'
import { CircularProgress } from '../../ui'
import { CalButton } from '../calendar/CalButton'
import { CalCheckbox } from '../calendar/CalCheckbox'
import styles from './PasswordPanel.module.css'
import { errorDetail, fieldNeedsCentering } from './setupHelpers'
import { SignInIcon } from './SignInIcon'
import { useSignupInfo } from './useSignupQueries'

export type PasswordPanelProps = {
  server: SavedServer
  /** The person's name; null for "Another account" (a name field is shown, prefilled with `initialUsername`). */
  name: string | null
  /** The person's Jellyfin id when a circle was pressed: "Forgot your password?" passes it on. */
  personId?: string | null
  initialUsername?: string
  /** The saved user's "Require login" choice: Stay signed in starts unticked for them. */
  requireLogin?: boolean
  onBack: () => void
  /** Signed in: the session is current. */
  onSuccess: () => void
}

/** `locked`: Jellyfin refused the account before the password (disabled, or locked after wrong passwords: a 403). */
type PanelError = { message: string; detail?: string | null; locked?: boolean }

/**
 * Replaces the TV app's login dialog for a person on the list (SwitchUserContent.kt:199-379 password mode). Web
 * additions: show/hide password, and "Stay signed in on this device", which is the TV app's "Require login" profile
 * protection turned around: unticked, this browser asks for the password again next time (requireLogin).
 */
export function PasswordPanel({ server, name, personId = null, initialUsername = '', requireLogin = false, onBack, onSuccess }: PasswordPanelProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const resetsOpen = useSignupInfo().data?.resetOpen === true
  const another = name == null
  const [username, setUsername] = useState(another ? initialUsername : name)
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const [stay, setStay] = useState(!requireLogin)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<PanelError | null>(null)
  const [attempts, setAttempts] = useState(0)
  const nameRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const ids = useId()
  // A sign-in keeps running after Back, as upstream's view-model job does; its failure is then a toast.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // Focus once, when the panel opens: the name field when it is empty, else the password. Web (owner): the page then
  // scrolls smoothly until the password field sits in the middle of the window (as near as the page allows), unless it
  // already sits there; instantly for people who ask for reduced motion. Focus itself never scrolls (no second jump).
  const focusName = useRef(another && !initialUsername.trim())
  useEffect(() => {
    const target = focusName.current ? nameRef.current : passwordRef.current
    target?.focus({ preventScroll: true })
    const anchor = passwordRef.current
    if (!anchor) return
    const r = anchor.getBoundingClientRect()
    if (!fieldNeedsCentering(r.top, r.height, window.innerHeight)) return
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    anchor.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' })
  }, [])

  const submit = async () => {
    if (busy || !username.trim()) return
    setBusy(true)
    setError(null)
    try {
      // unticked: the token is never written to storage, only kept by this session (security review F6)
      await loginWithPassword(server, username, password, { remember: stay })
      onSuccess()
    } catch (err) {
      const invalid = err instanceof SessionError && err.kind === 'invalid-credentials'
      // Jellyfin checks "disabled" before the password (UserManager.cs:585) and answers 403 (board AN-Locked)
      const locked = err instanceof SessionError && err.kind === 'forbidden'
      const message = invalid ? t('web_error_invalid_credentials') : locked ? t(resetsOpen ? 'web_account_locked' : 'web_account_locked_admin') : t('web_error_login')
      if (!mounted.current) {
        toast(`${t('error')}: ${invalid ? message : (errorDetail(t, err) ?? message)}`, { long: true })
        return
      }
      setError({ message, detail: invalid || locked ? null : errorDetail(t, err), locked })
      setAttempts((a) => a + 1)
      passwordRef.current?.select()
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <form
      className={styles.panel}
      data-password-panel={another ? 'another' : 'person'}
      aria-label={another ? t('web_login_another') : t('web_login_password_for', { name })}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onBack()
        }
      }}
    >
      {another ? (
        <>
          <label className={styles.label} htmlFor={`${ids}-name`}>
            {t('username')}
          </label>
          <span className={styles.field}>
            <input
              ref={nameRef}
              id={`${ids}-name`}
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              dir="auto"
              value={username}
              data-focusable
              onChange={(e) => {
                setUsername(e.target.value)
                setError(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  passwordRef.current?.focus()
                }
              }}
            />
          </span>
        </>
      ) : (
        // for password managers: the account the password belongs to
        <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      )}
      <label className={styles.label} htmlFor={`${ids}-password`}>
        {another ? t('password') : t('web_login_password_for', { name })}
      </label>
      <span className={styles.field} data-invalid={error ? '' : undefined}>
        <input
          ref={passwordRef}
          id={`${ids}-password`}
          type={shown ? 'text' : 'password'}
          name="password"
          autoComplete="current-password"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="go"
          dir="ltr"
          value={password}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${ids}-error` : undefined}
          data-focusable
          onChange={(e) => {
            setPassword(e.target.value)
            setError(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void submit()
            }
          }}
        />
        <CalButton
          variant="bare"
          label={shown ? t('web_login_hide_password') : t('web_login_show_password')}
          aria-pressed={shown}
          className={styles.reveal}
          icon={<SignInIcon name={shown ? 'eyeOff' : 'eye'} size={18} />}
          onClick={() => {
            setShown((s) => !s)
            passwordRef.current?.focus({ preventScroll: true })
          }}
        />
      </span>
      {error?.locked ? (
        <div className={styles.locked} id={`${ids}-error`} role="alert" data-testid="login-error" data-account-locked>
          <SignInIcon name="lock" size={20} strokeWidth={1.8} className={styles.lockedIcon} />
          <span className={styles.lockedText}>
            <b className={styles.lockedTitle}>{error.message}</b>
          </span>
        </div>
      ) : (
        // always there, one line high when empty: a wrong password does not move the buttons (flow test F07)
        <p className={styles.error} id={`${ids}-error`} role={error ? 'alert' : undefined} data-testid={error ? 'login-error' : undefined}>
          {error && <span>{error.message}</span>}
          {error?.detail && <span>{error.detail}</span>}
        </p>
      )}
      <CalCheckbox label={t('web_login_stay')} checked={stay} onChange={setStay} />
      <div className={styles.actions}>
        <CalButton variant="filled" fullWidth disabled={busy || !username.trim()} onClick={() => void submit()} data-sign-in>
          {busy ? <CircularProgress size={20} label={t('loading')} /> : t('web_login_sign_in')}
        </CalButton>
        <CalButton onClick={onBack} data-sign-in-back>
          {t('web_login_back')}
        </CalButton>
      </div>
      {/* board FP-Entry: under the password box; the phone first, then a request to whoever runs the server */}
      <CalButton variant="link" className={styles.forgot} onClick={() => void navigate(nav.reset(username.trim(), another ? null : personId))} data-forgot-password>
        {t('web_reset_forgot')}
      </CalButton>
      {attempts > 2 && (
        <div className={styles.trouble}>
          <span>{t('web_trouble_logging_in')}</span>
          <CalButton variant="link" onClick={() => void navigate(nav.debug())}>
            {t('show_debug_info')}
          </CalButton>
        </div>
      )}
    </form>
  )
}
