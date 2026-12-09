// "Reject" on a sign-up request (board SA-More): a confirmation saying the request is closed and erased after 30 days, and that the person sees "Your request was not approved" on the device the request came from. No email (owner, 2026-12-08: mail comes later).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { signupApi, type SignupRow } from '../../../api/signup'
import { isolate } from '../../../lib/bidi'
import { AdminConfirm } from '../ui/AdminConfirm'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { describeSignupFailure, useRefreshAfterDecision } from './signupQueries'
import styles from './Signups.module.css'

export function RejectDialog({ row, onClose }: { row: SignupRow | null; onClose: () => void }) {
  const { t } = useTranslation()
  const refresh = useRefreshAfterDecision()
  const [busy, setBusy] = useState(false)
  if (!row) return null
  const confirm = async () => {
    setBusy(true)
    try {
      await signupApi.admin.reject(row.id, { notify: false })
      notice(t('web_admin_signups_rejected_notice', { p1: isolate(row.username) }))
      onClose()
    } catch (e) {
      notice(t('web_admin_signups_reject_failed', { p1: describeSignupFailure(e) }), { kind: 'error' })
    } finally {
      setBusy(false)
      void refresh()
    }
  }
  return (
    <AdminConfirm
      open
      title={t('web_admin_signups_reject_title', { p1: isolate(row.username) })}
      body={t('web_admin_signups_reject_body')}
      cancelLabel={t('web_admin_signups_cancel')}
      confirmLabel={t('web_admin_signups_reject')}
      tone="danger"
      busy={busy}
      onCancel={onClose}
      onConfirm={() => void confirm()}
      marker="admin-signup-reject"
    >
      <p className={styles.quietNote}>
        <LineIcon name="info" />
        <span>{t('web_admin_signups_reject_seen', { p1: isolate(row.username) })}</span>
      </p>
    </AdminConfirm>
  )
}
