// One sign-up request in the "Waiting for approval" panel (board SA-Waiting): name, language, who they are, how long it waited (or its link's days left), and its actions by kind; a card on a phone.
import { useTranslation } from 'react-i18next'
import type { SignupRow } from '../../../api/signup'
import { AdminButton } from '../ui/AdminButton'
import { Avatar } from '../ui/Avatar'
import { LineIcon } from '../ui/LineIcon'
import { isReset } from './approval'
import { daysLeft, durationText, languageName, type SignupKind } from './signupsModel'
import styles from './Signups.module.css'

export type SignupAction = 'approve' | 'reject' | 'link' | 'remove' | 'finish' | 'renew'

export function SignupLine({ row, kind, now, renewing, onAction }: { row: SignupRow; kind: SignupKind; now: number; renewing?: boolean; onAction: (a: SignupAction, row: SignupRow) => void }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const left = daysLeft(row.oneTimeExpiresAt, now)
  const reset = isReset(row)
  return (
    <li className={styles.row} data-admin-signup={row.id} data-state={row.state} data-kind={kind} data-request={reset ? 'reset' : 'signup'}>
      <span className={styles.nameCell}>
        {reset ? (
          <span className={styles.keyMark} aria-hidden="true">
            <LineIcon name="key" />
          </span>
        ) : (
          <Avatar name={row.username} id={row.id} size={32} />
        )}
        <span className={styles.nameLines}>
          <span className={styles.name} dir="auto">
            {row.username}
          </span>
          {reset && <span className={styles.small}>{t('web_admin_signups_reset_tag')}</span>}
        </span>
      </span>
      <span className={styles.langCell}>
        <span className={styles.lang} lang={row.language}>
          {languageName(row.language)}
        </span>
      </span>
      <span className={styles.noteCell} dir="auto">
        {row.note}
      </span>
      <span className={styles.whenCell}>
        {kind === 'approved' ? (
          <>
            <span>{t('web_admin_signups_approved_ago', { p1: durationText(Math.max(0, now - Date.parse(row.decidedAt ?? row.createdAt)), lang) })}</span>
            <span className={styles.small} data-expired={left === 0 || undefined}>
              {left > 0 ? t('web_admin_signups_link_left', { count: left }) : t('web_admin_signups_link_expired')}
            </span>
          </>
        ) : kind === 'asked' ? (
          <>
            <span className={styles.warnText}>{t('web_admin_signups_link_asked', { p1: durationText(Math.max(0, now - Date.parse(row.linkAskedAt ?? row.createdAt)), lang) })}</span>
            <span className={styles.small}>{t('web_admin_signups_link_expired_short')}</span>
          </>
        ) : kind === 'unfinished' ? (
          <span className={styles.warnText}>{t('web_admin_signups_unfinished')}</span>
        ) : kind === 'busy' ? (
          <span className={styles.small}>{t('web_admin_signups_busy')}</span>
        ) : (
          durationText(Math.max(0, now - Date.parse(row.createdAt)), lang)
        )}
      </span>
      <span className={styles.actions} role="group" aria-label={t('web_admin_signups_actions', { p1: row.username })}>
        {kind === 'waiting' && (
          <>
            <AdminButton kind="textDanger" onClick={() => onAction('reject', row)} data-admin-signup-action="reject">
              {t('web_admin_signups_reject')}
            </AdminButton>
            <AdminButton kind="primary" onClick={() => onAction('approve', row)} data-admin-signup-action="approve">
              {t('web_admin_signups_approve')}
            </AdminButton>
          </>
        )}
        {kind === 'unfinished' && (
          <>
            <AdminButton kind={reset ? 'text' : 'textDanger'} onClick={() => onAction('remove', row)} data-admin-signup-action="remove">
              {t(reset ? 'web_admin_signups_reset_cancel' : 'web_admin_signups_remove')}
            </AdminButton>
            <AdminButton kind="primary" onClick={() => onAction('finish', row)} data-admin-signup-action="finish">
              {t('web_admin_signups_finish')}
            </AdminButton>
          </>
        )}
        {kind === 'approved' && (
          <AdminButton kind="text" onClick={() => onAction('link', row)} data-admin-signup-action="link">
            {t('web_admin_signups_copy_link')}
          </AdminButton>
        )}
        {/* the person asked again from their device: a sign-up gets it there with one click; a reset goes through the
            owner's own channel first (security review F3), the device that asked only after a confirmation */}
        {kind === 'asked' &&
          (reset ? (
            <>
              <AdminButton kind="text" onClick={() => onAction('renew', row)} data-admin-signup-action="renew">
                {t('web_admin_signups_renew_device')}
              </AdminButton>
              <AdminButton kind="primary" onClick={() => onAction('link', row)} data-admin-signup-action="link">
                {t('web_admin_signups_copy_link')}
              </AdminButton>
            </>
          ) : (
            <>
              <AdminButton kind="text" onClick={() => onAction('link', row)} data-admin-signup-action="link">
                {t('web_admin_signups_copy_link')}
              </AdminButton>
              <AdminButton kind="primary" onClick={() => onAction('renew', row)} loading={renewing} data-admin-signup-action="renew">
                {t('web_admin_signups_renew')}
              </AdminButton>
            </>
          ))}
      </span>
    </li>
  )
}
