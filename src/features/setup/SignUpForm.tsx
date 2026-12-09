// "Ask for an account" (boards SU-Form, SU-Form-Errors, SU-Phone-Form): the name to sign in with, "Who are you?", the email only when the owner switches it on; the bot check runs from the moment it opens.
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { isSignupError, signupApi, type SignupInfo } from '../../api/signup'
import { getDeviceId } from '../../api/session'
import { nav } from '../../app/nav'
import { CalButton } from '../calendar/CalButton'
import { useBotCheck } from './botCheck'
import f from './formFields.module.css'
import { SetupCard } from './SetupCard'
import { SignInIcon } from './SignInIcon'
import { storeRequest, type StoredRequest } from './signupStore'
import { checkSignupForm, limitMessage, type FormErrors } from './signupView'

export type SignUpFormProps = {
  info: SignupInfo
  serverName: string
  onSent: (r: StoredRequest) => void
  /** The server says sign-ups closed meanwhile. */
  onClosed: () => void
}

const isolate = (s: string) => `⁨${s}⁩`

export function SignUpForm({ info, serverName, onSent, onClosed }: SignUpFormProps) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [note, setNote] = useState('')
  const [email, setEmail] = useState('')
  const [website, setWebsite] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})
  const [banner, setBanner] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const bot = useBotCheck()
  const nameRef = useRef<HTMLInputElement>(null)
  const noteRef = useRef<HTMLTextAreaElement>(null)

  const nameError = errors.username === 'length' ? t('web_signup_err_name') : errors.username === 'chars' ? t('web_signup_err_name_chars') : null
  const noteError = errors.note === 'missing' ? t('web_signup_err_who') : errors.note === 'long' ? t('web_signup_err_who_long') : null

  const send = async () => {
    if (sending) return
    const found = checkSignupForm({ username, note })
    setErrors(found)
    setBanner(null)
    if (found.username) return nameRef.current?.focus()
    if (found.note) return noteRef.current?.focus()
    setSending(true)
    try {
      const name = username.normalize('NFC').trim()
      // the request's language is the page's (designer: one control, the switch in the top row; no second setting)
      const pageLanguage = i18n.language.split('-')[0]
      const language = info.languages.includes(pageLanguage) ? pageLanguage : (info.languages[0] ?? 'en')
      // waits quietly for the puzzle (started when the form opened) and the minimum fill time
      const { ticket } = await bot.send(({ altcha, elapsedMs }) =>
        signupApi.submit({
          username: name,
          language,
          note: note.trim(),
          email: info.askEmail ? email.trim() || null : null,
          // a bot that filled the hidden field gets the normal answer from the server; it needs no proof of work
          altcha: website ? '' : altcha,
          website,
          elapsedMs,
          // a repeat from this browser for the same name replaces its own pending request (owner)
          deviceId: getDeviceId(),
        }),
      )
      const stored: StoredRequest = { ticket, kind: 'signup', askedName: name, language, sentAt: Date.now() }
      storeRequest(stored)
      onSent(stored)
    } catch (e) {
      if (isSignupError(e, 'closed')) onClosed()
      else if (isSignupError(e, 'rate_limited')) setBanner(limitMessage(t, e.retryAfterS, i18n.language))
      else if (isSignupError(e, 'cap_reached')) setBanner(t('web_signup_full'))
      else if (isSignupError(e, 'bot_check_failed')) setBanner(t('web_signup_err_bot'))
      else if (isSignupError(e, 'invalid')) setBanner(t('web_signup_err_invalid'))
      else setBanner(t('web_signup_err_network'))
    } finally {
      setSending(false)
    }
  }

  return (
    <SetupCard wide title={t('web_signup_title')} body={t('web_signup_intro', { server: isolate(serverName) })} data-signup-view="form">
      <form
        className={f.stack}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <div className={f.group}>
          <label className={f.label} htmlFor="signup-name">
            {t('web_signup_username')}
          </label>
          <span className={f.field} data-invalid={nameError ? '' : undefined}>
            <input
              ref={nameRef}
              id="signup-name"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              dir="auto"
              maxLength={64}
              value={username}
              aria-invalid={nameError ? true : undefined}
              aria-describedby="signup-name-note"
              data-focusable
              onChange={(e) => {
                setUsername(e.target.value)
                if (errors.username) setErrors((x) => ({ ...x, username: undefined }))
              }}
            />
          </span>
          {nameError ? (
            <span className={f.error} id="signup-name-note" role="alert">
              <SignInIcon name="warn" size={14} />
              {nameError}
            </span>
          ) : (
            <span className={f.hint} id="signup-name-note">
              {t('web_signup_username_hint')}
            </span>
          )}
        </div>
        <div className={f.group}>
          <label className={f.label} htmlFor="signup-who">
            {t('web_signup_who')}
          </label>
          <span className={f.field} data-invalid={noteError ? '' : undefined}>
            <textarea
              ref={noteRef}
              id="signup-who"
              name="note"
              rows={3}
              dir="auto"
              maxLength={600}
              value={note}
              aria-invalid={noteError ? true : undefined}
              aria-describedby="signup-who-note"
              data-focusable
              onChange={(e) => {
                setNote(e.target.value)
                if (errors.note) setErrors((x) => ({ ...x, note: undefined }))
              }}
            />
          </span>
          {noteError ? (
            <span className={f.error} id="signup-who-note" role="alert">
              <SignInIcon name="warn" size={14} />
              {noteError}
            </span>
          ) : (
            <span className={f.hint} id="signup-who-note">
              {t('web_signup_who_hint')}
            </span>
          )}
        </div>
        {info.askEmail && (
          <div className={f.group}>
            <label className={f.label} htmlFor="signup-email">
              {info.requireEmail ? t('web_signup_email_required') : t('web_signup_email')}
            </label>
            <span className={f.field}>
              <input id="signup-email" name="email" type="email" autoComplete="email" dir="ltr" placeholder="name@example.com" value={email} data-focusable onChange={(e) => setEmail(e.target.value)} />
            </span>
            <span className={f.hint}>{t('web_signup_email_hint')}</span>
          </div>
        )}
        {/* for bots only: off screen, hidden from assistive technology, out of the tab order (its label is never shown) */}
        <span className={f.honeypot} aria-hidden>
          <label>
            Website
            <input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </label>
        </span>
        {banner && (
          <div className={f.banner} role="alert" data-signup-banner>
            <SignInIcon name="warn" size={18} className={f.bannerIcon} />
            {banner}
          </div>
        )}
        <div className={f.actions}>
          <CalButton variant="filled" size={48} fullWidth disabled={sending} onClick={() => void send()} data-signup-send aria-busy={sending}>
            {sending ? t('web_signup_sending') : t('web_signup_send')}
          </CalButton>
          <CalButton variant="link" className={f.center} onClick={() => void navigate(nav.users())}>
            {t('web_signup_back')}
          </CalButton>
        </div>
      </form>
    </SetupCard>
  )
}
