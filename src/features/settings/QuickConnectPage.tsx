// /quick-connect: approve the code another phone or computer shows; the drawer's "Quick Connect" item opens it with the code field focused (owner: as accessible as it can be), and a QR scanned at home asks once, with one tap (option E); after an approval it says "Done" and leaves.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'
import type { QcDevice, QcQrWhy } from '../../api/qcPopup/types'
import { clearBackdrop } from '../../app/backdrop'
import { nav } from '../../app/nav'
import { isolateIn, leaveAfterApproval, QC_DONE_MS } from './leaveQuickConnect'
import { qcDeviceLabel, qcPausedUntil } from './qcPopupText'
import { QuickConnectApprove } from './QuickConnectApprove'
import { capturedQuickConnectTap, forgetQuickConnectTap } from './quickConnectLink'
import styles from './QuickConnectPage.module.css'
import { QuickConnectTapQuestion } from './QuickConnectTap'
import { QuickConnectTypeForm } from './QuickConnectTypeForm'
import { SignInIcon } from '../setup/SignInIcon'
import { useQcPausedUntil } from './useQcRequests'

type Fallback = QcQrWhy | 'error' | 'failed' | 'not_now' | 'screen_away'

/** Each reason in plain words: what happened, and that the code on the screen is typed instead (owner). */
const FALLBACK_TEXT: Record<Fallback, string> = {
  away: 'web_qc_why_away',
  stale: 'web_qc_why_stale',
  admin: 'web_qc_why_admin',
  error: 'web_qc_why_error',
  screen_away: 'web_qc_why_screen_away',
  failed: 'web_quick_connect_failed',
  not_now: 'web_qc_nothing_signed_in',
}

export default function QuickConnectPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  // after two Not me answers in a day the pop-ups pause (security review 4, Q10): said quietly here, where codes still work
  const pausedUntil = useQcPausedUntil()
  // a one-tap link, taken out of the address at start-up (security review 8, T3); read once, then forgotten
  const [scan] = useState(capturedQuickConnectTap)
  const tap = scan?.kind === 'tap' ? scan : null
  // why the code is typed after a scan, said in plain words (owner); a QR from a screen not at home says so at once
  const [fallback, setFallback] = useState<null | Fallback>(scan?.kind === 'screen_away' ? 'screen_away' : null)
  // approved: the device (from our server's label, when the QR said which), or null for a typed code
  const [done, setDone] = useState<{ device: QcDevice | null } | null>(null)
  useEffect(() => forgetQuickConnectTap(), [])
  // no picture of its own: the previous page's backdrop must not stay behind the card
  useEffect(() => clearBackdrop(), [])
  // Nothing else is read from the address: without our server's yes, the code is typed from the device in front of the
  // person (security review 7, Q11); any fragment is dropped unread.
  useEffect(() => {
    if (location.hash) void navigate(nav.quickConnect(), { replace: true, preventScrollReset: true })
  }, [location.hash, navigate])
  // Owner: the phone has nothing left to do once the other device is in. "Done" for about 1.5 s, then away from here.
  useEffect(() => {
    if (!done) return
    const timer = setTimeout(() => leaveAfterApproval(() => void navigate(nav.home(), { replace: true })), QC_DONE_MS)
    return () => clearTimeout(timer)
  }, [done, navigate])

  let body
  let title = t('quick_connect')
  if (done) {
    // designer, board QC-Scan C: a check and the words, then the phone leaves (owner)
    body = (
      <div className={styles.done} role="status" data-quick-connect-done>
        <SignInIcon name="check" size={32} strokeWidth={2.2} className={styles.doneCheck} />
        <p className={styles.doneText}>
          {done.device
            ? t('web_qc_done', { device: isolateIn(i18n.dir(i18n.language), t('web_qc_popup_quoted', { text: qcDeviceLabel(t, done.device) })) })
            : t('web_qc_done_unknown')}
        </p>
      </div>
    )
  } else if (tap && !fallback) {
    body = <QuickConnectTapQuestion tap={tap} onFallback={setFallback} onNotNow={() => setFallback('not_now')} onApproved={(device) => setDone({ device })} />
  } else if (fallback) {
    // after a scan without one tap: why, then the code typed (designer, board QC-Scan B)
    title = t('web_qc_phone_type_title')
    body = (
      <div data-quick-connect-fallback={fallback}>
        <QuickConnectTypeForm why={t(FALLBACK_TEXT[fallback])} onApproved={() => setDone({ device: null })} onNotNow={() => void navigate(nav.home(), { replace: true })} />
      </div>
    )
  } else {
    body = <QuickConnectApprove onApproved={() => setDone({ device: null })} />
  }
  return (
    <div className={styles.page} data-quick-connect-page>
      <section className={styles.card}>
        <h1 className={styles.title}>{title}</h1>
        {pausedUntil != null && !done && (
          <p className={styles.paused} data-qc-paused>
            {t('web_qc_popup_paused', { time: qcPausedUntil(pausedUntil, i18n.language) })}
          </p>
        )}
        {body}
      </section>
    </div>
  )
}
