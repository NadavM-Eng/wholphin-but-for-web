// "Decline…" on someone asking to request content (board SA-Access-Decline): who and why, an optional note for them, and that they see "Not approved" with it, search keeps working, and they may ask again after 7 days.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AccessRow } from '../../../api/seerrAccess/types'
import { isolate } from '../../../lib/bidi'
import { AdminConfirm } from '../ui/AdminConfirm'
import { notice } from '../ui/notices'
import { TextInput } from '../ui/TextInput'
import { errorKey, REASON_KEY } from './accessModel'
import { accessAdminApi, useRefreshAccess } from './accessQueries'
import styles from './DeclineAccessDialog.module.css'

/** The longest note kept (the server's limit, as for the person's own note). */
const NOTE_MAX = 200

export function DeclineAccessDialog({ row, onClose }: { row: AccessRow | null; onClose: () => void }) {
  const { t } = useTranslation()
  const refresh = useRefreshAccess()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  if (!row) return null
  const name = isolate(row.name)
  const close = () => {
    setNote('')
    onClose()
  }
  const confirm = async () => {
    const api = accessAdminApi()
    if (!api) return
    setBusy(true)
    try {
      const why = note.trim()
      await api.decline(row.id, why ? { reason: why } : undefined)
      notice(t('web_admin_access_declined_notice', { p1: name }))
      close()
    } catch (e) {
      notice(t('web_admin_access_decline_failed', { p1: name, p2: t(errorKey(e)) }), { kind: 'error' })
    } finally {
      setBusy(false)
      void refresh()
    }
  }
  const facts = [row.name, t(REASON_KEY[row.reason]), row.note ? `“${row.note}”` : null]
    .filter(Boolean)
    .join(' · ')
  return (
    <AdminConfirm
      open
      title={t('web_admin_access_decline_title', { p1: name })}
      body={
        <span className={styles.facts} dir="auto">
          {facts}
        </span>
      }
      cancelLabel={t('web_admin_access_cancel')}
      confirmLabel={t('web_admin_access_decline')}
      tone="danger"
      busy={busy}
      onCancel={close}
      onConfirm={() => void confirm()}
      marker="admin-access-decline"
    >
      <label className={styles.field}>
        <span className={styles.label}>{t('web_admin_access_decline_note', { p1: name })}</span>
        <TextInput value={note} onChange={setNote} label={t('web_admin_access_decline_note', { p1: name })} width="full" maxLength={NOTE_MAX} name="decline-note" />
      </label>
      <p className={styles.help}>{t('web_admin_access_decline_help', { p1: name })}</p>
    </AdminConfirm>
  )
}
