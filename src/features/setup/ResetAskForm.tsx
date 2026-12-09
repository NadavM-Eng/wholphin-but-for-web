// "Ask for a new password" (boards FP-Ask, FP-Phone-Ask): the name, who you are and how they can reach you, and a note that this device's name is sent too; the bot check runs from the moment it opens.
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { isSignupError, isValidResetName, NOTE_MAX, signupApi, type SignupInfo } from '../../api/signup'
import { deviceNameFromUserAgent, getDeviceId } from '../../api/session'
import { nav } from '../../app/nav'
import { CalButton } from '../calendar/CalButton'
import { useBotCheck } from './botCheck'
import f from './formFields.module.css'
import { SetupCard } from './SetupCard'
import { SignInIcon } from './SignInIcon'
import { storeRequest, type StoredRequest } from './signupStore'
import { limitMessage } from './signupView'

export type ResetAskFormProps = {
  info: SignupInfo
  initialName: string
  serverName: string
  onSent: (r: StoredRequest) => void
  /** The server says resets closed meanwhile. */
  onClosed: () => void
}

/** The clock, read only in event handlers. */
const now = () => Date.now()

const isolate = (s: string) => `⁨${s}⁩`

export function ResetAskForm({ info, initialName, serverName, onSent, onClosed }: ResetAskFormProps) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [name, setName] = useState(initialName)
  const [note, setNote] = useState('')
  const [website, setWebsite] = useState('')
  const [nameError, setNameError] = useState(false)
  const [noteError, setNoteError] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const bot = useBotCheck()
  const nameRef = useRef<HTMLInputElement>(null)
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const device = typeof navigator === 'undefined' ? '' : deviceNameFromUserAgent(navigator.userAgent)
  useEffect(() => {
    // the name usually comes from the circle: start in the note
    const first = initialName ? noteRef.current : nameRef.current
    first?.focus({ preventScroll: true })
  }, [initialName])

  const send = async () => {
    if (sending) return
    const badName = !isValidResetName(name)
    const badNote = !note.trim() || [...note.trim()].length > NOTE_MAX
    setNameError(badName)
    setNoteError(badNote)
    setBanner(null)
    if (badName) return nameRef.current?.focus()
    if (badNote) return noteRef.current?.focus()
    setSending(true)
    try {
      const username = name.normalize('NFC').trim()
      const language = info.languages.includes(i18n.language) ? i18n.language : (info.languages[0] ?? 'en')
      // The answer is the same whether the account exists or not (security review 1, requirement 5).
      // waits quietly for the puzzle (started when the form opened) and the minimum fill time
      const { ticket } = await bot.send(({ altcha, elapsedMs }) =>
        signupApi.requestReset({
          username,
          language,
          note: note.trim(),
          deviceId: getDeviceId(),
          deviceName: device || null,
          altcha: website ? '' : altcha,
          website,
          elapsedMs,
        }),
      )
      const stored: StoredRequest = { ticket, kind: 'reset', askedName: username, language: null, sentAt: now() }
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
    <SetupCard wide title={t('web_reset_ask')} body={t('web_reset_ask_intro', { server: isolate(serverName) })} data-signup-view="reset-ask">
      <form
        className={f.stack}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <div className={f.group}>
          <label className={f.label} htmlFor="reset-name">
            {t('web_reset_name')}
          </label>
          <span className={f.field} data-invalid={nameError ? '' : undefined}>
            <input
              ref={nameRef}
              id="reset-name"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              dir="auto"
              maxLength={64}
              value={name}
              aria-invalid={nameError ? true : undefined}
              data-focusable
              onChange={(e) => {
                setName(e.target.value)
                setNameError(false)
              }}
            />
          </span>
          {nameError && (
            <span className={f.error} role="alert">
              <SignInIcon name="warn" size={14} />
              {t('web_reset_err_name')}
            </span>
          )}
        </div>
        <div className={f.group}>
          <label className={f.label} htmlFor="reset-who">
            {t('web_reset_who')}
          </label>
          <span className={f.field} data-invalid={noteError ? '' : undefined}>
            <textarea
              ref={noteRef}
              id="reset-who"
              name="note"
              rows={3}
              dir="auto"
              maxLength={600}
              value={note}
              aria-invalid={noteError ? true : undefined}
              aria-describedby={noteError ? "reset-who-note" : undefined}
              data-focusable
              onChange={(e) => {
                setNote(e.target.value)
                setNoteError(false)
              }}
            />
          </span>
          {noteError && (
            <span className={f.error} id="reset-who-note" role="alert">
              <SignInIcon name="warn" size={14} />
              {t('web_reset_err_who')}
            </span>
          )}
        </div>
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
          <CalButton variant="filled" size={48} fullWidth disabled={sending} onClick={() => void send()} data-reset-send aria-busy={sending}>
            {sending ? t('web_signup_sending') : t('web_reset_send')}
          </CalButton>
          <CalButton variant="link" className={f.center} onClick={() => void navigate(nav.users())}>
            {t('web_reset_back')}
          </CalButton>
        </div>
      </form>
    </SetupCard>
  )
}
