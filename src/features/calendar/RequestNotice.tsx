// The notice after a request: a green check, 'Requested "The Winter Ledger".' and Undo, at the bottom start; it closes after 5 seconds.
import clsx from 'clsx'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { CalButton } from './CalButton'
import { CalIcon } from './CalIcon'
import cal from './calendar.module.css'
import styles from './RequestNotice.module.css'

export const NOTICE_MS = 5000

export type RequestNoticeProps = {
  title: string
  onUndo: () => void
  onDismiss: () => void
}

export function RequestNotice({ title, onUndo, onDismiss }: RequestNoticeProps) {
  const { t } = useTranslation()
  useEffect(() => {
    const id = window.setTimeout(onDismiss, NOTICE_MS)
    return () => window.clearTimeout(id)
  }, [onDismiss, title])
  const [before, after] = t('web_calendar_requested_toast', { title: '\u0000' }).split('\u0000')
  return createPortal(
    <div className={clsx(cal.cal, styles.notice)} role="status" data-calendar-notice>
      <span className={styles.check}>
        <CalIcon name="check" size={18} strokeWidth={2.4} />
      </span>
      <span className={styles.text}>
        {before}
        <bdi>{title}</bdi>
        {after}
      </span>
      <CalButton size={32} onClick={onUndo} data-calendar-undo>
        {t('web_calendar_undo')}
      </CalButton>
    </div>,
    document.body,
  )
}
