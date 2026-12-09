// "Send to the device that asked" on an expired reset link: a confirmation first, because a reset from that device goes around the owner's own channel (security review F3); then a fresh one-time password on the same ticket.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SignupRow } from '../../../api/signup'
import { isolate } from '../../../lib/bidi'
import { AdminConfirm } from '../ui/AdminConfirm'
import { notice } from '../ui/notices'
import { renewLink } from './approval'
import { describeSignupFailure, useApprovalDeps, useRefreshAfterDecision } from './signupQueries'

export function RenewResetDialog({ row, onClose }: { row: SignupRow | null; onClose: () => void }) {
  const { t } = useTranslation()
  const deps = useApprovalDeps()
  const refresh = useRefreshAfterDecision()
  const [busy, setBusy] = useState(false)
  if (!row) return null
  const confirm = async () => {
    setBusy(true)
    try {
      await renewLink(deps, row)
      notice(t('web_admin_signups_renewed', { p1: isolate(row.username) }))
      onClose()
    } catch (e) {
      notice(t('web_admin_signups_renew_failed', { p1: describeSignupFailure(e) }), { kind: 'error' })
    } finally {
      setBusy(false)
      void refresh()
    }
  }
  return (
    <AdminConfirm
      open
      title={t('web_admin_signups_renew_reset_title', { p1: isolate(row.username) })}
      body={t('web_admin_signups_renew_reset_body', { p1: isolate(row.deviceName ?? '?') })}
      cancelLabel={t('web_admin_signups_cancel')}
      confirmLabel={t('web_admin_signups_renew_device')}
      busy={busy}
      onCancel={onClose}
      onConfirm={() => void confirm()}
      marker="admin-signup-renew"
    />
  )
}
