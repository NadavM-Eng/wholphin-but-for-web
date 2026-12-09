// The one-tap question on a phone that scanned a Quick Connect QR at home (designer, board QC-Scan A): our server's label for that device, a check with "On your home network", the code in boxes to compare, Sign that device in and Not now; anything else falls back to typing the code.
import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { checkQrNonce } from '../../api/qcPopup/client'
import type { QcDevice, QcQrCheck, QcQrWhy } from '../../api/qcPopup/types'
import { getSession } from '../../api/session'
import { CircularProgress } from '../../ui'
import { CalButton } from '../calendar/CalButton'
import { SignInIcon } from '../setup/SignInIcon'
import { QcCodeBoxes } from './QcCodeBoxes'
import { qcDeviceLabel } from './qcPopupText'
import type { QuickConnectTap } from './quickConnectLink'
import styles from './QuickConnectTap.module.css'

export type QuickConnectTapQuestionProps = {
  tap: QuickConnectTap
  /** No one tap (why, as our server said, or no answer) or the code was refused: the ordinary form, saying why. */
  onFallback: (why: QcQrWhy | 'error' | 'failed') => void
  /** "Not now". */
  onNotNow: () => void
  /** Jellyfin approved it: the page says "Done" and leaves (owner). */
  onApproved: (device: QcDevice) => void
}

/** One check per number, however often the question mounts (the first check uses the number up on our server). */
const checks = new Map<string, Promise<QcQrCheck | 'error'>>()
function checkOnce(authorization: string, nonce: string): Promise<QcQrCheck | 'error'> {
  let p = checks.get(nonce)
  if (!p) {
    p = checkQrNonce(authorization, nonce).catch(() => 'error' as const)
    checks.set(nonce, p)
  }
  return p
}

/**
 * Option E (docs/spec/auth/qr-sign-in-research.md, qr-one-tap-plan.md): our server says whether one tap is allowed
 * and names the device from its own closed list, never from the link. The tap calls Jellyfin's Authorize with the
 * link's code and this session's own token and user id, as everywhere. Administrators never get one tap (Q2).
 */
export function QuickConnectTapQuestion({ tap, onFallback, onNotNow, onApproved }: QuickConnectTapQuestionProps) {
  const { t, i18n } = useTranslation()
  const [device, setDevice] = useState<QcDevice | null>(null)
  const [busy, setBusy] = useState(false)
  const approveRef = useRef<HTMLButtonElement>(null)
  const fallback = useRef(onFallback)
  useEffect(() => {
    fallback.current = onFallback
  })

  useEffect(() => {
    const s = getSession()
    if (!s) {
      fallback.current('error')
      return
    }
    // administrators never get one tap (Q2): no need to ask
    if (s.userDto.Policy?.IsAdministrator === true) {
      fallback.current('admin')
      return
    }
    let live = true
    void checkOnce(s.api.authorizationHeader, tap.nonce).then((r) => {
      if (!live) return
      if (r === 'error') fallback.current('error')
      else if (r.oneTap) setDevice(r.device)
      else fallback.current(r.why)
    })
    return () => {
      live = false
    }
  }, [tap.nonce])

  useEffect(() => {
    if (device) approveRef.current?.focus({ preventScroll: true })
  }, [device])

  const approve = async () => {
    const s = getSession()
    if (busy || !s) return
    setBusy(true)
    let ok = false
    try {
      ok = (await getAuthenticationApi(s.api).authorizeQuickConnect({ code: tap.code, userId: s.user.id })).data === true
    } catch {
      // an unknown or expired code (404), or no answer: the ordinary form says so
    }
    setBusy(false)
    if (ok && device) onApproved(device)
    else onFallback('failed')
  }

  if (!device) {
    return (
      <div className={styles.checking} data-quick-connect-tap-checking>
        <CircularProgress size={28} label={t('loading')} />
      </div>
    )
  }
  return (
    <div className={styles.tap} data-quick-connect-tap>
      <p className={styles.question}>
        {t('web_qc_tap_title_before')}{' '}
        {/* the label is page-language text from our server's closed list: isolated in the page's direction */}
        <bdi dir={i18n.dir(i18n.language)} className={styles.device} data-quick-connect-tap-device>
          {t('web_qc_popup_quoted', { text: qcDeviceLabel(t, device) })}
        </bdi>{' '}
        {t('web_qc_tap_title_after')}
      </p>
      <p className={styles.home}>
        <SignInIcon name="check" size={18} strokeWidth={2.2} className={styles.homeCheck} />
        <span>{t('web_qc_popup_home')}</span>
      </p>
      <p className={styles.compare}>{t('web_qc_tap_compare')}</p>
      <QcCodeBoxes code={tap.code} testId="quick-connect-tap-code" />
      <CalButton variant="filled" size={48} fullWidth disabled={busy} onClick={() => void approve()} ref={approveRef} data-quick-connect-tap-approve>
        {t('web_quick_connect_approve')}
      </CalButton>
      <CalButton size={48} fullWidth onClick={onNotNow} data-quick-connect-tap-not-now>
        {t('web_qc_tap_not_now')}
      </CalButton>
      <p className={styles.warning}>{t('web_qc_popup_warning')}</p>
    </div>
  )
}
