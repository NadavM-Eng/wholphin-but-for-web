// The Approve dialog of a sign-up request (boards SA-Approve, SA-Approve-Ticked; owner's answers 2026-12-08): the name to sign in with and its clash check, the libraries and rights (Downloads, Live TV, and Requests where Seerr access exists) with nothing ticked (Approve stays off until a library is, then a one-line summary), the note on what the account gets; it makes the account and sets exactly what was ticked. Also finishes an unfinished approval.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isSignupError, isValidUsername, type SignupRow } from '../../../api/signup'
import { isolate } from '../../../lib/bidi'
import { useStatsLibraries } from '../api/statsQueries'
import { useUsersList } from '../api/users'
import { AdminButton } from '../ui/AdminButton'
import { AdminDialog } from '../ui/AdminDialog'
import { CheckList } from '../ui/CheckList'
import { autoApproveKey, errorKey } from '../seerrAccess/accessModel'
import { accessAdminApi, useSeerrConnection } from '../seerrAccess/accessQueries'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { NumberField } from '../ui/NumberField'
import { TextInput } from '../ui/TextInput'
import { ApprovalError, runApproval, type ApprovalStep } from './approval'
import { describeSignupFailure, useApprovalDeps, useNewAccountLockout, useRefreshAfterDecision } from './signupQueries'
import { durationText, languageName, nameTaken } from './signupsModel'
import styles from './Signups.module.css'

/** Stands for the library list while the summary sentence is split around it (the list is drawn bold). */
const LIST_MARK = '\u0000'

export function ApproveDialog({ row, now, onClose }: { row: SignupRow | null; now: number; onClose: () => void }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const finishing = !!row?.jellyfinUserId
  return (
    <AdminDialog
      open={!!row}
      onClose={onClose}
      label={row ? t(finishing ? 'web_admin_signups_finish_title' : 'web_admin_signups_approve_title', { p1: row.username }) : undefined}
      size="form"
      busy={busy}
      marker="admin-signup-approve"
    >
      {row && <ApproveForm key={row.id} row={row} now={now} onClose={onClose} onBusy={setBusy} />}
    </AdminDialog>
  )
}

function ApproveForm({ row, now, onClose, onBusy }: { row: SignupRow; now: number; onClose: () => void; onBusy: (b: boolean) => void }) {
  const { t, i18n } = useTranslation()
  const libraries = useStatsLibraries()
  const users = useUsersList()
  const deps = useApprovalDeps()
  const lockoutAfter = useNewAccountLockout()
  const refresh = useRefreshAfterDecision()
  const finishing = !!row.jellyfinUserId
  const [name, setName] = useState(row.username)
  // Nothing is ticked at the start: a new account must not get a library by accident.
  const [folders, setFolders] = useState<string[]>([])
  const [rights, setRights] = useState<string[]>([])
  // "Requests" is offered where this server has Seerr access (the same action as approving an access ask)
  const requestsOffered = useSeerrConnection().data != null
  const [screens, setScreens] = useState<number | null>(null)
  const [step, setStep] = useState<ApprovalStep | null>(null)
  const [error, setError] = useState<string | null>(null)

  const trimmed = name.trim()
  const valid = isValidUsername(trimmed)
  const taken = !finishing && nameTaken(trimmed, (users.data ?? []).map((u) => u.Name))
  const known = new Set((libraries.data ?? []).map((l) => l.id))
  const chosen = folders.filter((id) => known.has(id))
  const ready = valid && !taken && chosen.length > 0 && users.isSuccess && step == null

  /**
   * "Requests" after the account exists: the account stands either way; a failure says so plainly with Try again
   * (security review: never a silent half-done state).
   */
  const grantRequests = async (userId: string, who: string): Promise<void> => {
    const access = accessAdminApi()
    if (!access) return
    try {
      const warn = autoApproveKey(await access.grant(userId))
      if (warn) notice(t(warn, { p1: isolate(who) }), { kind: 'warn' })
    } catch (e) {
      notice(t('web_admin_signups_requests_failed', { p1: isolate(who), p2: t(errorKey(e)) }), {
        kind: 'error',
        action: { label: t('web_admin_signups_requests_retry'), run: () => void grantRequests(userId, who) },
      })
    }
  }

  const submit = async () => {
    if (!ready) return
    setError(null)
    onBusy(true)
    try {
      const done = await runApproval(deps, row, trimmed, { libraryIds: chosen, downloads: rights.includes('downloads'), liveTv: rights.includes('liveTv'), maxSessions: screens ?? 0, lockoutAfter }, setStep)
      notice(t('web_admin_signups_approved_notice', { p1: isolate(trimmed) }))
      // "Requests" (owner): the new account also gets into Seerr with request permission; the account stands either way
      const access = accessAdminApi()
      // the id of the account just made (Jellyfin's own answer, recorded on the request), never anything typed here
      if (rights.includes('requests') && access && done.jellyfinUserId) void grantRequests(done.jellyfinUserId, trimmed)
      onBusy(false)
      onClose()
    } catch (e) {
      setError(failureText(e))
      onBusy(false)
    } finally {
      setStep(null)
      void refresh()
    }
  }

  const failureText = (e: unknown): string => {
    const why = describeSignupFailure(e)
    if (!(e instanceof ApprovalError)) return why
    if (e.step === 'begin') return isSignupError(e.cause, 'lease_taken') ? t('web_admin_signups_err_taken') : t('web_admin_signups_err_begin', { p1: why })
    if (e.account === 'removed') return t('web_admin_signups_err_removed', { p1: why })
    if (e.account === 'left') return t('web_admin_signups_err_left', { p1: why })
    if (e.account === 'safe') return t('web_admin_signups_err_safe', { p1: why })
    return t('web_admin_signups_err_create', { p1: why })
  }

  // "Dana will open Movies and Kids only." (board SA-Approve-Ticked, shortened in the copy review)
  const chosenNames = new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format((libraries.data ?? []).filter((l) => chosen.includes(l.id)).map((l) => isolate(l.name)))
  const [summaryBefore = '', summaryAfter = ''] = t('web_admin_signups_summary', { p1: isolate(trimmed || row.username), p2: LIST_MARK }).split(LIST_MARK)
  // the ticks show downloads, Live TV and requests; the summary says only which libraries (and the screen limit)
  const screensText = screens ? t('web_admin_signups_summary_screens', { count: screens }) : ''

  const waited = durationText(Math.max(0, now - Date.parse(row.createdAt)), i18n.language)
  const suggestion = `${trimmed} ${trimmed === row.username ? 'K' : '2'}`

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
      data-admin-signup-approve-form
    >
      <h2 className={styles.formTitle} dir="auto">
        {t(finishing ? 'web_admin_signups_finish_title' : 'web_admin_signups_approve_title', { p1: isolate(row.username) })}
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
      {finishing && <p className={styles.help}>{t('web_admin_signups_unfinished_note')}</p>}

      <label className={styles.field}>
        <span className={styles.label}>{t('web_admin_signups_name')}</span>
        <TextInput value={name} onChange={setName} label={t('web_admin_signups_name')} width="full" invalid={taken || (!valid && trimmed !== '')} disabled={finishing || step != null} maxLength={32} name="signup-name" autoFocus={!finishing} />
        {finishing ? (
          <span className={styles.help}>{t('web_admin_signups_name_fixed')}</span>
        ) : taken ? (
          <span className={styles.warn} role="alert" data-admin-signup-name-taken>
            {t('web_admin_signups_name_taken', { p1: isolate(trimmed), p2: isolate(suggestion) })}
          </span>
        ) : !valid ? (
          <span className={styles.warn} role="alert">
            {t('web_admin_signups_name_invalid')}
          </span>
        ) : null}
      </label>

      <fieldset className={styles.group} disabled={step != null}>
        <legend className={styles.label}>{t('web_admin_signups_libraries_for', { p1: isolate(trimmed || row.username) })}</legend>
        <CheckList items={(libraries.data ?? []).map((l) => ({ value: l.id, label: l.name }))} value={chosen} onChange={setFolders} label={t('web_admin_signups_libraries')} className={styles.twoColumns} />
      </fieldset>

      <fieldset className={styles.group} disabled={step != null}>
        <legend className={styles.label}>{t('web_admin_signups_rights')}</legend>
        <div className={styles.rights}>
          <CheckList
            items={[
              { value: 'downloads', label: t('web_admin_signups_downloads') },
              { value: 'liveTv', label: t('web_admin_signups_live_tv') },
              ...(requestsOffered ? [{ value: 'requests', label: t('web_admin_signups_requests') }] : []),
            ]}
            value={rights}
            onChange={setRights}
            label={t('web_admin_signups_rights')}
          />
          <label className={styles.screens}>
            <span>{t('web_admin_signups_screens')}</span>
            <NumberField value={screens} onChange={setScreens} label={t('web_admin_signups_screens')} min={1} max={50} integer className={styles.screensField} />
            <span className={styles.small}>{t('web_admin_signups_screens_help')}</span>
          </label>
        </div>
      </fieldset>

      {libraries.isSuccess && chosen.length > 0 && (
        <p className={styles.summaryBox} data-admin-signup-summary>
          <LineIcon name="ok" />
          <span>
            {summaryBefore}
            <strong>{chosenNames}</strong>
            {summaryAfter}
            {screensText && ` ${screensText}`}
          </span>
        </p>
      )}

      <p className={styles.quietNote} role="note">
        <LineIcon name="info" />
        <span>{t('web_admin_signups_hidden_note', { p1: isolate(trimmed || row.username) })}</span>
      </p>

      {step && (
        <p className={styles.help} role="status" data-admin-signup-step={step}>
          {t(`web_admin_signups_step_${step}`)}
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
        <AdminButton kind="primary" type="submit" disabled={!ready} loading={step != null} data-admin-signup-approve-submit>
          {t(finishing ? 'web_admin_signups_finish_submit' : 'web_admin_signups_approve_submit')}
        </AdminButton>
      </div>
    </form>
  )
}
