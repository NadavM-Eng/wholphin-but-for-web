// After a scan without one tap: why, in plain words, on a note card, then the code shown on that screen typed into six boxes, Sign that device in and Not now (designer, board QC-Scan B; owner: say why).
import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getSession } from '../../api/session'
import { CalButton } from '../calendar/CalButton'
import { SignInIcon } from '../setup/SignInIcon'
import { QC_CODE_LENGTH, QcCodeField } from './QcCodeField'
import styles from './QuickConnectTap.module.css'

export type QuickConnectTypeFormProps = {
  /** Why one tap was not possible, in plain words (owner). */
  why: string
  onApproved: () => void
  onNotNow: () => void
}

/** The typed code goes to Jellyfin's Authorize with this session's own token and user id, as everywhere. */
export function QuickConnectTypeForm({ why, onApproved, onNotNow }: QuickConnectTypeFormProps) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => field.current?.focus({ preventScroll: true }), [])

  const approve = async () => {
    const s = getSession()
    if (busy || !s || code.length !== QC_CODE_LENGTH) return
    setBusy(true)
    setFailed(false)
    let ok = false
    try {
      ok = (await getAuthenticationApi(s.api).authorizeQuickConnect({ code, userId: s.user.id })).data === true
    } catch {
      // an unknown or expired code (404), or no answer: said below
    }
    setBusy(false)
    if (ok) {
      onApproved()
      return
    }
    // the digits stay, selected, so new ones replace them (as on the sign-in pop-up)
    setFailed(true)
    requestAnimationFrame(() => {
      field.current?.focus({ preventScroll: true })
      field.current?.select()
    })
  }

  return (
    <form
      className={styles.tap}
      onSubmit={(e) => {
        e.preventDefault()
        void approve()
      }}
      data-quick-connect-type-form
    >
      <div className={styles.note} data-quick-connect-fallback-note>
        <SignInIcon name="info" size={18} strokeWidth={1.8} className={styles.noteIcon} />
        <p className={styles.noteText}>{why}</p>
      </div>
      <QcCodeField
        ref={field}
        value={code}
        onChange={(v) => {
          setCode(v)
          setFailed(false)
        }}
        onSubmit={() => void approve()}
        label={t('web_qc_popup_code_label')}
        invalid={failed}
      />
      {failed && (
        <p className={styles.problem} role="alert" data-quick-connect-problem="failed">
          {t('web_quick_connect_failed')}
        </p>
      )}
      <CalButton variant="filled" size={48} fullWidth disabled={busy || code.length !== QC_CODE_LENGTH} onClick={() => void approve()} data-quick-connect-type-approve>
        {t('web_quick_connect_approve')}
      </CalButton>
      <CalButton size={48} fullWidth onClick={onNotNow} data-quick-connect-type-not-now>
        {t('web_qc_tap_not_now')}
      </CalButton>
      <p className={styles.warning}>{t('web_qc_popup_warning')}</p>
    </form>
  )
}
