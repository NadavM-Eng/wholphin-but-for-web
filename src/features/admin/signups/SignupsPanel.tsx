// "Waiting for approval" on the Users page (boards SA-Closed, SA-Waiting, SA-Phone-Waiting, SA-Access-Queue): the count badge, the sign-ups switch and settings link, people asking to request content and sign-up requests to decide, then approved and half-made ones, and their dialogs; "Sign-ups" with a lock line while closed and empty. Absent when the server has neither sign-up nor Seerr access.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSession } from '../../../api/session'
import type { SignupRow } from '../../../api/signup'
import { AdminSwitch } from '../ui/AdminSwitch'
import { BlockError } from '../overview/BlockStates'
import { useNow } from '../overview/useNow'
import { notice } from '../ui/notices'
import { nav } from '../../../app/nav'
import { LineIcon } from '../ui/LineIcon'
import { Panel } from '../ui/Panel'
import { PanelLink } from '../ui/PanelLink'
import { isReset, renewLink } from './approval'
import { ApproveDialog } from './ApproveDialog'
import { ResetDialog } from './ResetDialog'
import { RejectDialog } from './RejectDialog'
import { RemoveUnfinishedDialog } from './RemoveUnfinishedDialog'
import { SetupLinkDialog } from './SetupLinkDialog'
import { SignupLine, type SignupAction } from './SignupLine'
import { describeSignupFailure, useApprovalDeps, useRefreshAfterDecision, useSetSignupsOpen, useSignupRows, useSignupSettings, useSignupsLive } from './signupQueries'
import { RenewResetDialog } from './RenewResetDialog'
import type { AccessRow } from '../../../api/seerrAccess/types'
import { AccessLine, type AccessAction } from '../seerrAccess/AccessLine'
import { autoApproveKey, errorKey, groupAsks } from '../seerrAccess/accessModel'
import { accessAdminApi, useAccessLive, useAccessRows, useRefreshAccess } from '../seerrAccess/accessQueries'
import { DecidedAccess } from '../seerrAccess/DecidedAccess'
import { DeclineAccessDialog } from '../seerrAccess/DeclineAccessDialog'
import { isolate } from '../../../lib/bidi'
import { badgeCount, groupRows, kindOf } from './signupsModel'
import styles from './Signups.module.css'

export function SignupsPanel() {
  const { t, i18n } = useTranslation()
  useSignupsLive()
  const rows = useSignupRows()
  const available = Array.isArray(rows.data)
  const settings = useSignupSettings(available)
  const setOpen = useSetSignupsOpen()
  const me = useSession()?.userDto.Id ?? null
  const now = useNow()
  const [dialog, setDialog] = useState<{
    action: SignupAction
    row: SignupRow
  } | null>(null)
  const deps = useApprovalDeps()
  const refresh = useRefreshAfterDecision()
  const [renewing, setRenewing] = useState<string | null>(null)
  useAccessLive()
  const access = useAccessRows()
  const refreshAccess = useRefreshAccess()
  const [declining, setDeclining] = useState<AccessRow | null>(null)
  const [approving, setApproving] = useState<string | null>(null)

  /** "Approve" on an access ask: one click; our server adds the person to Seerr, or gives request permission. */
  const approveAccess = async (row: AccessRow) => {
    const api = accessAdminApi()
    if (!api) return
    setApproving(row.id)
    try {
      const done = await api.approve(row.id)
      notice(t(row.reason === 'no_account' ? 'web_admin_access_approved_new' : 'web_admin_access_approved_permission', { p1: isolate(row.name) }))
      const warn = autoApproveKey(done.granted)
      if (warn) notice(t(warn, { p1: isolate(row.name) }), { kind: 'warn' })
    } catch (e) {
      notice(t('web_admin_access_approve_failed', { p1: isolate(row.name), p2: t(errorKey(e)) }), { kind: 'error' })
    } finally {
      setApproving(null)
      void refreshAccess()
    }
  }
  const actAccess = (action: AccessAction, row: AccessRow) => (action === 'decline' ? setDeclining(row) : void approveAccess(row))

  /** "Send new link" on a sign-up: one click, the device that asked finishes by itself. */
  const renew = async (row: SignupRow) => {
    setRenewing(row.id)
    try {
      await renewLink(deps, row)
      notice(t('web_admin_signups_renewed', { p1: isolate(row.username) }))
    } catch (e) {
      notice(t('web_admin_signups_renew_failed', { p1: describeSignupFailure(e) }), { kind: 'error' })
    } finally {
      setRenewing(null)
      void refresh()
    }
  }

  const accessAvailable = Array.isArray(access.data)
  const asks = groupAsks(access.data ?? []).waiting
  // Nothing at all while it is unknown or absent: most servers have neither sign-up nor Seerr access.
  if (!available && !accessAvailable && !(rows.isError && rows.data === undefined)) return null
  if (!available && !accessAvailable) {
    return (
      <Panel name="signups" title={t('web_admin_signups_title')}>
        <BlockError onRetry={() => void rows.refetch()} />
      </Panel>
    )
  }

  const list = rows.data ?? []
  const { decide, later } = groupRows(list, me, now)
  const count = badgeCount(list, me, now) + asks.length
  const open = settings.data?.open ?? false
  const close = () => setDialog(null)
  const act = (action: SignupAction, row: SignupRow) => (action === 'renew' && !isReset(row) ? void renew(row) : setDialog({ action, row }))
  const shown = (a: SignupAction) => (dialog?.action === a ? dialog.row : null)
  const signupOnly = (r: SignupRow | null) => (r && !isReset(r) ? r : null)
  const resetOnly = (r: SignupRow | null) => (r && isReset(r) ? r : null)

  const head = (
    <li className={styles.headRow} aria-hidden="true">
      <span>{t('web_admin_signups_column_name')}</span>
      <span>{t('web_admin_signups_column_language')}</span>
      <span>{t('web_admin_signups_column_note')}</span>
      <span>{t('web_admin_signups_column_waiting')}</span>
      <span />
    </li>
  )
  const line = (r: SignupRow) => <SignupLine key={r.id} row={r} kind={kindOf(r, me, now)} now={now} renewing={renewing === r.id} onAction={act} />
  const askLine = (r: AccessRow) => <AccessLine key={`access-${r.id}`} row={r} now={now} busy={approving === r.id} onAction={actAccess} />
  const waitingAny = decide.length > 0 || asks.length > 0

  return (
    <Panel
      name="signups"
      title={t(list.length || asks.length || !available ? 'web_admin_signups_title' : 'web_admin_signups_title_empty')}
      mark={
        count > 0 ? (
          <span className={styles.badge} aria-label={t('web_admin_signups_badge', { count })} data-admin-signup-badge>
            {new Intl.NumberFormat(i18n.language).format(count)}
          </span>
        ) : undefined
      }
      end={
        <>
          {available && settings.data && (
            <label className={styles.openSwitch} data-admin-signups-open={open}>
              <span>{t(open ? 'web_admin_signups_open' : 'web_admin_signups_closed_label')}</span>
              <AdminSwitch
                checked={open}
                disabled={setOpen.isPending}
                label={t('web_admin_signups_open')}
                onChange={(next) =>
                  setOpen.mutate(next, {
                    onSuccess: (s) => notice(t(s.open ? 'web_admin_signups_opened' : 'web_admin_signups_closed')),
                  })
                }
              />
            </label>
          )}
          {available && <PanelLink to={nav.admin.signupSettings()}>{t('web_admin_signups_settings')}</PanelLink>}
        </>
      }
      className={styles.panel}
    >
      {list.length === 0 && asks.length === 0 ? (
        <p className={styles.empty} data-admin-signups-empty={open ? 'open' : 'closed'}>
          {available && !open && settings.data && <LineIcon name="lock" />}
          <span>{t(open || !settings.data ? 'web_admin_signups_empty' : 'web_admin_signups_empty_closed')}</span>
        </p>
      ) : (
        <div className={styles.tableBox}>
          {waitingAny && (
            <ul className={styles.list} aria-label={t('web_admin_signups_title')}>
              {head}
              {asks.map(askLine)}
              {decide.map(line)}
            </ul>
          )}
          {later.length > 0 && (
            <>
              <h3 className={styles.subTitle}>{t('web_admin_signups_later')}</h3>
              <ul className={styles.list} aria-label={t('web_admin_signups_later')}>
                {!waitingAny && head}
                {later.map(line)}
              </ul>
            </>
          )}
        </div>
      )}
      {accessAvailable && <DecidedAccess now={now} />}
      <ApproveDialog row={signupOnly(shown('approve') ?? shown('finish'))} now={now} onClose={close} />
      <ResetDialog row={resetOnly(shown('approve') ?? shown('finish'))} now={now} onClose={close} onLink={(approved) => setDialog({ action: 'link', row: approved })} />
      <RejectDialog row={shown('reject')} onClose={close} />
      <SetupLinkDialog row={shown('link')} onClose={close} />
      <RenewResetDialog row={shown('renew')} onClose={close} />
      <RemoveUnfinishedDialog row={shown('remove')} onClose={close} />
      <DeclineAccessDialog row={declining} onClose={() => setDeclining(null)} />
    </Panel>
  )
}
