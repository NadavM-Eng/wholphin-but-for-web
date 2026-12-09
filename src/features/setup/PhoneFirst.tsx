// "Sign in with your phone" (boards FP-First, FP-Phone-First): Jellyfin's Quick Connect code in big digits, three steps, and "New code"; a signed-in phone lets this screen in, no new password needed.
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { announceQuickConnect } from '../../api/qcPopup/client'
import type { QcAnnounceBody } from '../../api/qcPopup/types'
import { initiateQuickConnect, SessionError, waitForQuickConnect, type SavedServer } from '../../api/session'
import { toast } from '../../app/toast'
import { CircularProgress } from '../../ui'
import { CalButton } from '../calendar/CalButton'
import styles from './PhoneFirst.module.css'
import { QuickConnectQr } from './QuickConnectQr'
import { SignInIcon } from './SignInIcon'

export type PhoneFirstProps = {
  server: SavedServer
  /** Signed in through the phone. */
  onSignedIn: () => void
  /**
   * Whom this sign-in is for, when the page knows: their open Wholphin Web pages then show "Someone wants to sign in as
   * you" (only with QC_POPUP_ENABLED). Never the code or this device's name (security review 4, Q1 and Q3).
   */
  person?: QcAnnounceBody | null
}

export function PhoneFirst({ server, onSignedIn, person = null }: PhoneFirstProps) {
  const { t } = useTranslation()
  const [code, setCode] = useState<string | null>(null)
  const [failed, setFailed] = useState<'expired' | 'error' | null>(null)
  const [run, setRun] = useState(0)
  const done = useRef(onSignedIn)
  const whom = useRef(person)
  const saved = useRef(server)
  const tRef = useRef(t)
  // signed in: no new code, ever (the sign-in itself updates the saved server, which must not start another one)
  const signedIn = useRef(false)
  useEffect(() => {
    done.current = onSignedIn
    whom.current = person
    saved.current = server
    tRef.current = t
  })

  // A code, then polling until a signed-in device approves it (the same Quick Connect as the sign-in dialog). Keyed on
  // the server's address, not its object: a new object for the same server would start a second code, and announce it
  // again, leaving the person a second pop-up right after they approved the first.
  useEffect(() => {
    if (signedIn.current) return
    const abort = new AbortController()
    const target = saved.current
    void (async () => {
      try {
        const req = await initiateQuickConnect(target)
        if (abort.signal.aborted) return
        setCode(req.code)
        // only once a code is on screen; the answer says nothing, so nothing waits for it
        if (whom.current) void announceQuickConnect(whom.current)
        const session = await waitForQuickConnect(target, req.secret, abort.signal)
        signedIn.current = true
        // option E: this screen says who it is now signed in as (the phone may have been anyone's at home)
        toast(tRef.current('web_qc_signed_in_as', { name: session.user.name ?? '' }), { long: true })
        done.current()
      } catch (err) {
        if (abort.signal.aborted || (err instanceof SessionError && err.kind === 'cancelled')) return
        setCode(null)
        // Jellyfin forgets a request after a few minutes: polling then answers 404
        setFailed(err instanceof SessionError && err.status === 404 ? 'expired' : 'error')
      }
    })()
    return () => abort.abort()
  }, [server.id, server.url, run])

  const again = () => {
    setFailed(null)
    setCode(null)
    setRun((n) => n + 1)
  }

  return (
    <section className={styles.box} data-reset-phone>
      <div className={styles.head}>
        <SignInIcon name="phone" size={24} strokeWidth={1.8} className={styles.headIcon} />
        <h2 className={styles.title}>{t('web_reset_phone_title')}</h2>
      </div>
      <p className={styles.text}>{t('web_reset_phone_intro')}</p>
      {code ? (
        <div className={styles.code} dir="ltr" role="img" aria-label={code.split('').join(' ')} data-testid="quick-connect-code">
          {code.split('').map((d, i) => (
            <span key={i} className={styles.digit}>
              {d}
            </span>
          ))}
        </div>
      ) : (
        !failed && (
          <div className={styles.codeWait}>
            <CircularProgress size={28} label={t('loading')} />
          </div>
        )
      )}
      <ol className={styles.steps}>
        {(['web_reset_step1', 'web_reset_step2', 'web_reset_step3'] as const).map((k, i) => (
          <li key={k} className={styles.step}>
            <span className={styles.stepNo}>{i + 1}</span>
            <span>{t(k)}</span>
          </li>
        ))}
      </ol>
      {/* owner: a phone already signed in can scan this instead of typing the code */}
      {code && <QuickConnectQr code={code} />}
      <div className={styles.status} role="status">
        {failed ? (
          <span className={styles.statusText}>{failed === 'expired' ? t('web_quick_connect_expired') : t('web_quick_connect_error')}</span>
        ) : (
          <>
            <CircularProgress size={14} />
            <span className={styles.statusText}>
              {t('web_reset_waiting_phone')} {t('web_reset_code_valid')}
            </span>
          </>
        )}
        <CalButton size={36} onClick={again} data-reset-new-code>
          {t('web_reset_new_code')}
        </CalButton>
      </div>
    </section>
  )
}
