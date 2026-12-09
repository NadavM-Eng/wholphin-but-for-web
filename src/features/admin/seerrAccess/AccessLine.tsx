// One person asking to request content, in the "Waiting for approval" list (board SA-Access-Queue): name with the "Request content" tag, no language, why they ask (no request account, or one that can't request) with their note in italics, how long they waited, and "Decline…" / "Approve"; a card on a phone.
import { useTranslation } from 'react-i18next'
import type { AccessRow } from '../../../api/seerrAccess/types'
import { AdminButton } from '../ui/AdminButton'
import { Avatar } from '../ui/Avatar'
import { LineIcon } from '../ui/LineIcon'
import { durationText } from '../signups/signupsModel'
import { REASON_KEY } from './accessModel'
import styles from '../signups/Signups.module.css'
import own from './AccessLine.module.css'

export type AccessAction = 'approve' | 'decline'

export function AccessLine({ row, now, busy, onAction }: { row: AccessRow; now: number; busy: boolean; onAction: (a: AccessAction, row: AccessRow) => void }) {
  const { t, i18n } = useTranslation()
  return (
    <li className={styles.row} data-admin-access={row.id} data-state={row.state} data-kind="access">
      <span className={styles.nameCell}>
        <Avatar name={row.name} id={row.jellyfinUserId} size={32} />
        <span className={styles.nameLines}>
          <span className={styles.name} dir="auto">
            {row.name}
          </span>
          <span className={own.tag}>
            <LineIcon name="request" size={12} />
            {t('web_admin_access_tag')}
          </span>
        </span>
      </span>
      <span className={`${styles.langCell} ${own.langNone}`}>
        <span className={own.none}>{t('web_admin_access_language_none')}</span>
      </span>
      <span className={`${styles.noteCell} ${own.reasonCell}`} data-admin-access-reason={row.reason}>
        <span>{t(REASON_KEY[row.reason])}</span>
        {row.note && (
          <span className={own.note} dir="auto">
            “{row.note}”
          </span>
        )}
      </span>
      <span className={styles.whenCell}>{durationText(Math.max(0, now - Date.parse(row.createdAt)), i18n.language)}</span>
      <span className={styles.actions} role="group" aria-label={t('web_admin_access_actions', { p1: row.name })}>
        <AdminButton kind="textDanger" disabled={busy} onClick={() => onAction('decline', row)} data-admin-access-action="decline">
          {t('web_admin_access_decline_open')}
        </AdminButton>
        <AdminButton kind="primary" loading={busy} onClick={() => onAction('approve', row)} data-admin-access-action="approve">
          {t('web_admin_access_approve')}
        </AdminButton>
      </span>
    </li>
  )
}
