// "One request at a time": on the reset page, when this browser already waits on another request, it says so plainly with Cancel right there, instead of refusing in silence (owner).
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { signupApi } from '../../api/signup'
import { nav } from '../../app/nav'
import { CircularProgress } from '../../ui'
import { CalButton } from '../calendar/CalButton'
import f from './formFields.module.css'
import styles from './OtherRequestNotice.module.css'
import { SignInIcon } from './SignInIcon'
import { clearStoredRequest, type StoredRequest } from './signupStore'
import { viewOf } from './signupView'
import { useRequestStatus } from './useSignupQueries'

const isolate = (s: string) => `⁨${s}⁩`

/** Views where a request still waits on someone, so a second one is held back. */
const OPEN_VIEWS = new Set(['waiting', 'choose-password', 'link-expired'])

export type OtherRequestNoticeProps = {
  stored: StoredRequest
  /** The stored request is gone (cancelled here, or nothing left to wait for): the page offers its own request again. */
  onCleared: () => void
}

export function OtherRequestNotice({ stored, onCleared }: OtherRequestNoticeProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const status = useRequestStatus(stored.ticket)
  const view = status.data ? viewOf(status.data) : null
  const [busy, setBusy] = useState(false)
  const open = view != null && OPEN_VIEWS.has(view)

  // Not answered, finished or gone: nothing waits any more, so it holds nothing back.
  useEffect(() => {
    if (view && !OPEN_VIEWS.has(view)) {
      clearStoredRequest()
      onCleared()
    }
  }, [view, onCleared])

  if (!open) {
    return status.isError ? null : (
      <div className={styles.loading}>
        <CircularProgress size={24} label={t('loading')} />
      </div>
    )
  }

  const name = stored.askedName.trim()
  const reset = stored.kind === 'reset'
  const text = reset
    ? name
      ? t('web_request_busy_reset', { name: isolate(name) })
      : t('web_request_busy_reset_anon')
    : name
      ? t('web_request_busy_signup', { name: isolate(name) })
      : t('web_request_busy_signup_anon')

  const cancel = async () => {
    setBusy(true)
    try {
      await signupApi.withdraw(stored.ticket)
    } catch {
      // already approved or gone: this browser lets go of it all the same
    }
    clearStoredRequest()
    setBusy(false)
    onCleared()
  }

  return (
    <div className={styles.notice} role="status" data-other-request={stored.kind}>
      <SignInIcon name="info" size={20} className={styles.icon} />
      <div className={styles.text}>
        <p className={styles.title}>{t('web_request_busy_title')}</p>
        <p className={styles.body}>{text}</p>
        <div className={f.row}>
          <CalButton variant="filled" disabled={busy} onClick={() => void cancel()} data-other-request-cancel>
            {t('web_request_busy_cancel')}
          </CalButton>
          <CalButton onClick={() => void navigate(nav.signup())} data-other-request-open>
            {t('web_request_busy_open')}
          </CalButton>
        </div>
      </div>
    </div>
  )
}
