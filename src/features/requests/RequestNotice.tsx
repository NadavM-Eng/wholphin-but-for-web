// The notice after a request, at the bottom start for 5 seconds: 'Requested "The Harbor at Night".' with Undo, or the failure with Try again.
import clsx from 'clsx'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { CalButton } from '../calendar/CalButton'
import { CalIcon } from '../calendar/CalIcon'
import cal from '../calendar/calendar.module.css'
import req from './requests.module.css'
import styles from './RequestNotice.module.css'
import type { Notice } from './useRequestFlow'

/** R-Film: "a notice offers Undo for 5 seconds". */
export const REQUEST_NOTICE_MS = 5000
/** A refusal has a reason to read and nothing to press: it stays longer. */
export const REFUSAL_NOTICE_MS = 10000

const REFUSAL_KEY = { exists: 'web_request_refused_exists', listed: 'web_request_refused_listed' } as const

export type RequestNoticeProps = {
  notice: Notice
  onUndo: () => void
  onDismiss: () => void
}

export function RequestNotice({ notice, onUndo, onDismiss }: RequestNoticeProps) {
  const { t } = useTranslation()
  const done = notice.kind === 'done'
  const reason = notice.kind === 'failed' ? (notice.reason ?? null) : null
  useEffect(() => {
    const id = window.setTimeout(onDismiss, reason ? REFUSAL_NOTICE_MS : REQUEST_NOTICE_MS)
    return () => window.clearTimeout(id)
  }, [onDismiss, notice, reason])
  // the title is an isolate inside the sentence (it may be in the other script)
  const [before, after] = t(done ? 'web_request_done_toast' : reason ? 'web_request_refused_toast' : 'web_request_failed_toast', { title: '\u0000' }).split('\u0000')
  return createPortal(
    <div className={clsx(cal.cal, req.req, styles.notice, !done && styles.failed)} role="status" data-request-notice={notice.kind}>
      <span className={styles.mark}>{done ? <CalIcon name="check" size={18} strokeWidth={2.4} /> : <CalIcon name="warning" size={18} />}</span>
      <span className={styles.text}>
        {before}
        <bdi>{notice.title}</bdi>
        {after}
        {reason && (
          <span className={styles.reason} data-request-refusal={reason}>
            {t(REFUSAL_KEY[reason])}
          </span>
        )}
      </span>
      {done ? (
        <CalButton size={36} onClick={onUndo} data-request-undo>
          {t('web_request_undo')}
        </CalButton>
      ) : reason ? null : (
        <CalButton
          size={36}
          onClick={() => {
            onDismiss()
            notice.retry()
          }}
          data-request-retry
        >
          {t('web_request_try_again')}
        </CalButton>
      )}
    </div>,
    document.body,
  )
}
