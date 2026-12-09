// "Your account request" on the sign-in page while this browser waits on a request (board SU-Entry): waiting, approved, not approved or no answer; pressing it opens the request's page.
import clsx from 'clsx'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { nav } from '../../app/nav'
import styles from './RequestCard.module.css'
import { SignInIcon, type SignInIconName } from './SignInIcon'
import { clearStoredRequest, type StoredRequest } from './signupStore'
import { sentAgo, viewOf } from './signupView'
import { useRequestStatus } from './useSignupQueries'

export function RequestCard({ stored }: { stored: StoredRequest }) {
  const { t, i18n } = useTranslation()
  const status = useRequestStatus(stored.ticket)
  const view = status.data ? viewOf(status.data) : null

  // Nothing left to wait for on this device.
  useEffect(() => {
    if (view === 'finished' || view === 'gone') clearStoredRequest()
  }, [view])
  if (!view || view === 'finished' || view === 'gone') return null

  const reset = stored.kind === 'reset'
  const look: Record<'waiting' | 'choose-password' | 'link-expired' | 'rejected' | 'no-answer', [SignInIconName, string, string]> = {
    waiting: ['bell', styles.primary, `${t('web_signup_waiting')}${stored.sentAt != null ? ` · ${t('web_signup_sent_ago', { when: sentAgo(stored.sentAt, status.dataUpdatedAt, i18n.language) })}` : ''}`],
    'choose-password': ['check', styles.green, reset ? t('web_reset_card_approved') : t('web_signup_card_approved')],
    'link-expired': ['lock', styles.muted, t('web_link_expired_title')],
    rejected: ['info', styles.muted, t('web_signup_card_rejected')],
    'no-answer': ['clock', styles.muted, t('web_signup_card_no_answer')],
  }
  const [icon, tone, line] = look[view]
  return (
    <Link to={nav.signup()} className={clsx(styles.card, tone)} data-focusable data-request-card={view}>
      <SignInIcon name={icon} size={20} className={styles.icon} />
      <span className={styles.text}>
        <b className={styles.title}>{reset ? t('web_reset_your_request') : t('web_signup_your_request')}</b>
        <span className={styles.line}>{line}</span>
      </span>
      <SignInIcon name="chevronEnd" size={18} className={styles.chevron} />
    </Link>
  )
}
