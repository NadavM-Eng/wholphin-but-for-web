// The dialog of a password-reset request (password-reset-plan 4.5-4.6, owner's answers 2026-12-08): the named account (found, administrator, locked out, or disabled on purpose with an explicit "also enable" tick), its last sign-in, whether the device the browser names was used with it before (information only, unverifiable), other open requests for the name, and Approve, which sets a one-time password and unlocks the account. Also finishes an unfinished reset.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isSignupError, type SignupRow } from '../../../api/signup'
import { isolate } from '../../../lib/bidi'
import { useUsersList } from '../api/users'
import { AdminButton } from '../ui/AdminButton'
import { AdminDialog } from '../ui/AdminDialog'
import { CheckList } from '../ui/CheckList'
import { adminWhen } from '../ui/adminWhen'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { ResetError, runReset, type ResetStep } from './approval'
import { describeSignupFailure, useApprovalDeps, useDevicesOf, useRefreshAfterDecision } from './signupQueries'
import { deviceSeen, durationText, findAccount, languageName } from './signupsModel'
import { useLockoutEnforced } from '../users/lockout'
import styles from './Signups.module.css'

/** `onLink`: after an approval that goes out as a link (F3), open the set-up link dialog for the approved row. */
export function ResetDialog({ row, now, onClose, onLink }: { row: SignupRow | null; now: number; onClose: () => void; onLink: (approved: SignupRow) => void }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  return (
    <AdminDialog open={!!row} onClose={onClose} label={row ? t('web_admin_signups_reset_title', { p1: row.username }) : undefined} size="form" busy={busy} marker="admin-signup-reset">
      {row && <ResetForm key={row.id} row={row} now={now} onClose={onClose} onLink={onLink} onBusy={setBusy} />}
    </AdminDialog>
  )
}

function ResetForm({ row, now, onClose, onLink, onBusy }: { row: SignupRow; now: number; onClose: () => void; onLink: (approved: SignupRow) => void; onBusy: (b: boolean) => void }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const users = useUsersList()
  const deps = useApprovalDeps()
  const refresh = useRefreshAfterDecision()
  const lockoutWorks = useLockoutEnforced()
  const account = users.data ? findAccount(row.username, users.data, lockoutWorks) : undefined
  const devices = useDevicesOf(account && !account.admin ? account.id : null)
  const seen = devices.data && account ? deviceSeen(row.deviceId, devices.data, account.id) : undefined
  const [step, setStep] = useState<ResetStep | null>(null)
  const [error, setError] = useState<string | null>(null)
  // a lockout by wrong passwords is undone with the reset (owner); an account an administrator disabled only when ticked
  const [enable, setEnable] = useState<string[]>([])
  const disabledOnPurpose = !!account && account.disabled && !account.lockedOut
  // Security fix F3 (owner, 2026-12-08): a device never used with this account (or none named, or no answer about it)
  // does not get the new-password screen; the owner sends a link through their own channel instead
  const viaLink = devices.isError || seen === null || (seen !== undefined && !seen.seen)
  const known = seen !== undefined || devices.isError
  const ready = !!account && !account.admin && step == null && known && (!disabledOnPurpose || enable.length > 0)

  const submit = async () => {
    if (!account || !ready) return
    setError(null)
    onBusy(true)
    try {
      const approved = await runReset(deps, row, account.id, { enable: account.lockedOut || enable.length > 0, deliver: viaLink ? 'link' : 'device' }, setStep)
      onBusy(false)
      if (viaLink) {
        onLink(approved)
      } else {
        notice(t('web_admin_signups_reset_done', { p1: isolate(account.name) }))
        onClose()
      }
    } catch (e) {
      const why = describeSignupFailure(e)
      setError(
        !(e instanceof ResetError)
          ? why
          : e.step === 'begin' && isSignupError(e.cause, 'lease_taken')
            ? t('web_admin_signups_err_taken')
            : e.account === 'changed'
              ? t('web_admin_signups_reset_err_changed', { p1: why })
              : t('web_admin_signups_reset_err_untouched', { p1: why }),
      )
      onBusy(false)
    } finally {
      setStep(null)
      void refresh()
    }
  }

  const waited = durationText(Math.max(0, now - Date.parse(row.createdAt)), lang)
  const when = (iso: string | null) => (iso ? adminWhen(Date.parse(iso), now, lang) : t('web_admin_signups_reset_never'))
  const others = Math.max(0, row.openForName - 1)

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
      data-admin-signup-reset-form
    >
      <h2 className={styles.formTitle} dir="auto">
        <LineIcon name="key" /> {t('web_admin_signups_reset_title', { p1: isolate(row.username) })}
      </h2>
      <p className={styles.summary}>
        <span dir="auto">{row.username}</span>
        {' · '}
        {languageName(row.language)}
        {' · '}
        <q dir="auto">{row.note}</q>
        {' · '}
        {t('web_admin_signups_waited', { p1: waited })}
      </p>

      <dl className={styles.facts}>
        <dt>{t('web_admin_signups_reset_account')}</dt>
        <dd data-admin-signup-reset-account={account === undefined ? 'loading' : account === null ? 'missing' : account.admin ? 'admin' : account.lockedOut ? 'locked' : account.disabled ? 'disabled' : 'found'}>
          {account === undefined ? (
            '…'
          ) : account === null ? (
            <span className={styles.warnText}>{t('web_admin_signups_reset_missing')}</span>
          ) : account.admin ? (
            <span className={styles.warnText}>{t('web_admin_signups_reset_admin')}</span>
          ) : account.lockedOut ? (
            <span className={styles.warnText}>{t('web_admin_signups_reset_locked')}</span>
          ) : account.disabled ? (
            <span className={styles.warnText}>{t('web_admin_signups_reset_disabled')}</span>
          ) : (
            t('web_admin_signups_reset_found')
          )}
        </dd>
        {account && !account.admin && (
          <>
            <dt>{t('web_admin_signups_reset_last_signin')}</dt>
            <dd>{when(account.lastLogin)}</dd>
            <dt>{t('web_admin_signups_reset_device')}</dt>
            <dd data-admin-signup-reset-device={seen === undefined ? 'loading' : seen === null ? 'unknown' : seen.seen ? 'seen' : 'new'}>
              {seen === undefined
                ? '…'
                : seen === null
                  ? t('web_admin_signups_reset_device_unknown')
                  : seen.seen
                    ? t('web_admin_signups_reset_device_seen', { p1: isolate(seen.name), p2: when(seen.lastUsed) })
                    : t('web_admin_signups_reset_device_new')}
              <span className={styles.factNote}>{t('web_admin_signups_reset_device_note')}</span>
            </dd>
          </>
        )}
        {others > 0 && (
          <>
            <dt>{t('web_admin_signups_reset_others_label')}</dt>
            <dd className={styles.warnText}>{t('web_admin_signups_reset_others', { count: others })}</dd>
          </>
        )}
      </dl>

      {disabledOnPurpose && (
        <CheckList
          items={[{ value: 'enable', label: t('web_admin_signups_reset_enable') }]}
          value={enable}
          onChange={setEnable}
          label={t('web_admin_signups_reset_enable')}
          column
        />
      )}

      {account && !account.admin && viaLink && (
        <p className={styles.nothingTicked} role="note" data-admin-signup-reset-via-link>
          <LineIcon name="warn" />
          <span>{t('web_admin_signups_reset_via_link')}</span>
        </p>
      )}

      <p className={styles.quietNote} role="note">
        <LineIcon name="info" />
        <span>{t(viaLink ? 'web_admin_signups_reset_note_link' : 'web_admin_signups_reset_note')}</span>
      </p>

      {step && (
        <p className={styles.help} role="status" data-admin-signup-step={step}>
          {t(`web_admin_signups_reset_step_${step}`)}
        </p>
      )}
      {error && (
        <p className={styles.error} role="alert" data-admin-signup-error>
          {error}
        </p>
      )}
      <div className={styles.buttons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose} disabled={step != null}>
          {t('web_admin_signups_cancel')}
        </AdminButton>
        <AdminButton kind="primary" type="submit" disabled={!ready} loading={step != null} data-admin-signup-reset-submit>
          {t(viaLink ? 'web_admin_signups_reset_submit_link' : row.jellyfinUserId ? 'web_admin_signups_reset_finish' : 'web_admin_signups_reset_submit')}
        </AdminButton>
      </div>
    </form>
  )
}
