// "Decided (n)" under the waiting list in "Waiting for approval", closed at first: everyone who got Seerr access through us (asked, or given at sign-up) or was declined, when and by which administrator, what they got (a new Seerr account or request permission, and a warning when their requests approve themselves) or why they were declined, and Remove. The server drops these after 30 days.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AccessRow } from '../../../api/seerrAccess/types'
import { isolate } from '../../../lib/bidi'
import { useUsersList } from '../api/users'
import { normaliseId } from '../overview/statsModel'
import { AdminButton } from '../ui/AdminButton'
import { Avatar } from '../ui/Avatar'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { durationText } from '../signups/signupsModel'
import styles from '../signups/Signups.module.css'
import own from './AccessLine.module.css'
import { autoApproveShortKey, errorKey, grantKey, REASON_KEY } from './accessModel'
import { accessAdminApi, useDecidedAccess, useRefreshAccess } from './accessQueries'

export function DecidedAccess({ now }: { now: number }) {
  const { t, i18n } = useTranslation()
  const decided = useDecidedAccess()
  const users = useUsersList()
  const refresh = useRefreshAccess()
  const [open, setOpen] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)
  const rows = [...(decided.data ?? [])].sort((a, b) => Date.parse(b.decidedAt ?? b.createdAt) - Date.parse(a.decidedAt ?? a.createdAt))
  if (rows.length === 0) return null

  const adminName = (id: string | null) => {
    const hit = id ? (users.data ?? []).find((u) => normaliseId(u.Id) === normaliseId(id)) : undefined
    return hit?.Name ?? t('web_admin_access_by_unknown')
  }
  const remove = async (row: AccessRow) => {
    const api = accessAdminApi()
    if (!api) return
    setRemoving(row.id)
    try {
      await api.remove(row.id)
      notice(t('web_admin_access_removed_notice', { p1: isolate(row.name) }))
    } catch (e) {
      notice(t('web_admin_access_remove_failed', { p1: isolate(row.name), p2: t(errorKey(e)) }), { kind: 'error' })
    } finally {
      setRemoving(null)
      void refresh()
    }
  }

  return (
    // the table box sets the rows' columns (and the phone cards below its width), as for the waiting list
    <div className={styles.tableBox} data-admin-access-decided={open ? 'open' : 'closed'}>
      <AdminButton kind="text" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={own.decidedToggle} data-admin-access-decided-toggle>
        <span className={open ? own.chevronOpen : own.chevron} aria-hidden="true">
          ›
        </span>
        {t('web_admin_access_decided', { count: rows.length })}
      </AdminButton>
      {open && (
        <ul className={styles.list} aria-label={t('web_admin_access_decided', { count: rows.length })}>
          {rows.map((row) => {
            const approved = row.state === 'approved'
            const ago = durationText(Math.max(0, now - Date.parse(row.decidedAt ?? row.createdAt)), i18n.language)
            const got = approved ? grantKey(row.granted) : null
            const auto = approved ? autoApproveShortKey(row.granted) : null
            const outcome = [approved ? (got ? t(got) : null) : row.declineReason ? `“${row.declineReason}”` : null, t('web_admin_access_by', { p1: isolate(adminName(row.decidedBy)) })]
              .filter(Boolean)
              .join(' · ')
            return (
              <li key={row.id} className={styles.row} data-admin-access-decided-row={row.id} data-state={row.state}>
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
                <span className={`${styles.noteCell} ${own.reasonCell}`}>
                  <span>{t(REASON_KEY[row.reason])}</span>
                  <span className={own.outcome} dir="auto">
                    {outcome}
                  </span>
                  {auto && (
                    <span className={own.autoWarn} data-admin-access-auto>
                      <LineIcon name="warn" size={14} />
                      {t(auto)}
                    </span>
                  )}
                </span>
                <span className={styles.whenCell}>
                  <span className={approved ? undefined : styles.warnText}>{t(approved ? 'web_admin_access_state_approved_ago' : 'web_admin_access_state_declined_ago', { p1: ago })}</span>
                </span>
                <span className={styles.actions}>
                  <AdminButton kind="text" loading={removing === row.id} onClick={() => void remove(row)} data-admin-access-action="remove">
                    {t('web_admin_access_remove')}
                  </AdminButton>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
