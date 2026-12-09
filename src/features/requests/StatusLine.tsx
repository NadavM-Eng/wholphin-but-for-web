// One status of a title or a season: its mark and words in the status's colour ("Waiting for approval" with the bell), and an optional second line saying who, when or why.
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import { CalIcon } from '../calendar/CalIcon'
import cal from '../calendar/calendar.module.css'
import type { RowStatus } from './requestStatus'
import { STATUS_KEY } from './requestText'
import styles from './StatusLine.module.css'

export type StatusLineProps = {
  status: Exclude<RowStatus, 'none'>
  sub?: string | null
  className?: string
}

function Mark({ status }: { status: StatusLineProps['status'] }) {
  switch (status) {
    case 'waiting':
      return <CalIcon name="bell" size={16} strokeWidth={2.2} />
    case 'approved':
      return (
        <span className={cal.mirror}>
          <CalIcon name="arrow" size={16} strokeWidth={2.2} />
        </span>
      )
    case 'partly':
      return <i className={styles.hollow} />
    case 'library':
      return <CalIcon name="play" size={14} />
    case 'gone':
      return <i className={styles.ring} />
    case 'declined':
      return <CalIcon name="close" size={16} strokeWidth={2.2} />
    case 'failed':
      return <CalIcon name="warning" size={16} />
  }
}

export function StatusLine({ status, sub, className }: StatusLineProps) {
  const { t } = useTranslation()
  return (
    <span className={clsx(styles.status, className)} data-request-status={status}>
      <span className={clsx(styles.line, styles[status])}>
        <span className={styles.mark} aria-hidden>
          <Mark status={status} />
        </span>
        <span>{t(STATUS_KEY[status])}</span>
      </span>
      {sub && (
        <span className={styles.sub} data-request-sub>
          {sub}
        </span>
      )}
    </span>
  )
}
