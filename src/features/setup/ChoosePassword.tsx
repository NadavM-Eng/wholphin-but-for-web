// "You are in!" (boards SU-States, AN-Renamed): the approved person chooses their own password, twice, any length (empty after a warning); then the app signs them in and writes the language they asked in.
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { finishWithPassword, isSignupError, signupApi } from '../../api/signup'
import { SessionError, type SavedServer } from '../../api/session'
import { nav } from '../../app/nav'
import { setPref } from '../../stores/preferences'
import { CircularProgress } from '../../ui'
import { CalButton } from '../calendar/CalButton'
import { EmptyPasswordDialog } from './EmptyPasswordDialog'
import f from './formFields.module.css'
import { PasswordField } from './PasswordField'
import { SetupCard } from './SetupCard'
import { SignInIcon } from './SignInIcon'
import { clearStoredRequest, type StoredRequest } from './signupStore'
import { wasRenamed } from './signupView'

export type ChoosePasswordProps = {
  server: SavedServer
  stored: StoredRequest
  /** The account's final name (the owner may have changed it). */
  username: string
  serverName: string
  /** Signed in with the new password. */
  onFinished: () => void
  /** The link stopped working meanwhile: look at the request again. */
  onStale: () => void
}

const isolate = (s: string) => `⁨${s}⁩`

export function ChoosePassword({ server, stored, username, serverName, onFinished, onStale }: ChoosePasswordProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [mismatch, setMismatch] = useState(false)
  const [askEmpty, setAskEmpty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const first = useRef<HTMLInputElement>(null)
  const renamed = wasRenamed(stored.askedName, username)
  const reset = stored.kind === 'reset'

  const save = async (emptyConfirmed = false) => {
    if (busy) return
    setError(null)
    if (pw !== pw2) {
      setMismatch(true)
      return
    }
    if (!pw && !emptyConfirmed) {
      setAskEmpty(true)
      return
    }
    setBusy(true)
    try {
      await finishWithPassword({ api: signupApi, server, ticket: stored.ticket, password: pw })
      // the language chosen on the form becomes the person's own (preferences follow the new session already)
      if (stored.language) setPref('userInterfaceLanguage', stored.language)
      clearStoredRequest()
      onFinished()
    } catch (e) {
      if (isSignupError(e, 'wrong_state', 'not_found')) onStale()
      else if (e instanceof SessionError && e.kind === 'invalid-credentials') setError(t('web_signup_finish_link_broken', { server: isolate(serverName) }))
      else setError(t('web_signup_finish_failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SetupCard
      icon="check"
      tone="green"
      title={reset ? t('web_reset_new_title') : t('web_signup_approved_title')}
      body={
        reset
          ? t('web_reset_new_body')
          : renamed
            ? t('web_signup_renamed', { name: isolate(username) })
            : t('web_signup_approved_body', { name: isolate(username) })
      }
      data-signup-view="choose-password"
    >
      <form
        className={f.stack}
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {/* for password managers: the account the new password belongs to */}
        <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
        <PasswordField
          ref={first}
          label={reset ? t('web_reset_password') : t('web_signup_password')}
          value={pw}
          onChange={(v) => {
            setPw(v)
            setMismatch(false)
          }}
        />
        <PasswordField
          name="new-password-again"
          label={reset ? t('web_reset_password2') : t('web_signup_password2')}
          value={pw2}
          error={mismatch ? t('web_signup_err_mismatch') : null}
          onEnter={() => void save()}
          onChange={(v) => {
            setPw2(v)
            setMismatch(false)
          }}
        />
        {error && (
          <div className={f.banner} role="alert">
            <SignInIcon name="warn" size={18} className={f.bannerIcon} />
            {error}
          </div>
        )}
        <CalButton variant="filled" size={48} fullWidth disabled={busy} onClick={() => void save()} data-signup-finish>
          {busy ? <CircularProgress size={20} label={t('loading')} /> : reset ? t('web_reset_save') : t('web_signup_finish')}
        </CalButton>
      </form>
      {/* every full card ends with "Back to sign in" under its main button (designer, flow test G09) */}
      <CalButton variant="link" className={f.center} onClick={() => void navigate(nav.users())}>
        {t('web_signup_back')}
      </CalButton>
      {askEmpty && (
        <EmptyPasswordDialog
          name={username}
          onChoose={() => {
            setAskEmpty(false)
            requestAnimationFrame(() => first.current?.focus())
          }}
          onContinue={() => {
            setAskEmpty(false)
            void save(true)
          }}
        />
      )}
    </SetupCard>
  )
}
