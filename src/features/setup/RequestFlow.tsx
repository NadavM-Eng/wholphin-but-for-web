// What the person's own page shows for the request this browser is waiting on: request sent, choose a password, link expired, not approved, or no answer (boards SU-States, AN-No-Answer, AN-Link-Expired).
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { signupApi } from '../../api/signup'
import type { SavedServer } from '../../api/session'
import { nav } from '../../app/nav'
import { toast } from '../../app/toast'
import { Button, CircularProgress, ErrorMessage } from '../../ui'
import { CalButton } from '../calendar/CalButton'
import { ChoosePassword } from './ChoosePassword'
import f from './formFields.module.css'
import styles from './RequestFlow.module.css'
import { SetupCard } from './SetupCard'
import { SignInIcon } from './SignInIcon'
import { clearStoredRequest, storeRequest, type StoredRequest } from './signupStore'
import { sentAgo, viewOf } from './signupView'
import { SIGNUP_STATUS_KEY, useRequestStatus } from './useSignupQueries'

export type RequestFlowProps = {
  server: SavedServer
  stored: StoredRequest
  serverName: string
  /** The stored request was cleared: the page shows the form (or "closed") again. */
  onCleared: () => void
}

const isolate = (s: string) => `⁨${s}⁩`

export function RequestFlow({ server, stored, serverName, onCleared }: RequestFlowProps) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const status = useRequestStatus(stored.ticket)
  const [busy, setBusy] = useState(false)
  const view = status.data ? viewOf(status.data) : null

  // A ticket from a link does not know its kind until the server says.
  const kind = status.data && status.data !== 'gone' ? status.data.kind : stored.kind
  useEffect(() => {
    if (kind !== stored.kind) storeRequest({ ...stored, kind })
  }, [kind, stored])

  // Finished elsewhere, withdrawn, or replaced by a newer link: nothing to wait for on this device.
  useEffect(() => {
    if (view !== 'finished' && view !== 'gone') return
    clearStoredRequest()
    if (view === 'gone') toast(t('web_signup_gone'), { long: true })
    void navigate(nav.users(), { replace: true })
  }, [view, navigate, t])

  const refresh = () => void queryClient.invalidateQueries({ queryKey: SIGNUP_STATUS_KEY })
  const clear = () => {
    clearStoredRequest()
    queryClient.removeQueries({ queryKey: SIGNUP_STATUS_KEY })
    onCleared()
  }
  const back = (
    <CalButton variant="link" className={f.center} onClick={() => void navigate(nav.users())}>
      {t('web_signup_back')}
    </CalButton>
  )

  if (status.isPending) {
    return (
      <div className={styles.loading}>
        <CircularProgress size={40} label={t('loading')} />
      </div>
    )
  }
  if (status.isError || !status.data || status.data === 'gone') {
    if (status.isError) {
      return (
        <div className={styles.error}>
          <ErrorMessage title={t('web_error_title')} message={t('web_signup_err_network')} />
          <Button onClick={refresh}>{t('retry')}</Button>
        </div>
      )
    }
    return null
  }
  const s = status.data
  const name = s.username ?? stored.askedName
  const reset = s.kind === 'reset'

  switch (view) {
    case 'waiting':
      return (
        <SetupCard
          icon="clock"
          title={reset ? t('web_reset_sent_title') : t('web_signup_sent_title')}
          body={reset ? t('web_reset_sent_body') : t('web_signup_sent_body', { name: isolate(stored.askedName || name) })}
          data-signup-view="waiting"
        >
          <div className={styles.waitingRow} role="status">
            <SignInIcon name={reset ? 'key' : 'bell'} size={18} className={styles.bell} />
            <b className={styles.waitingText}>{reset ? t('web_reset_waiting') : t('web_signup_waiting')}</b>
            {stored.sentAt != null && <span className={styles.ago}>{t('web_signup_sent_ago', { when: sentAgo(stored.sentAt, status.dataUpdatedAt, i18n.language) })}</span>}
          </div>
          <div className={f.row}>
            <CalButton onClick={() => void navigate(nav.users())}>{t('web_signup_back')}</CalButton>
            <CalButton
              className={styles.withdraw}
              disabled={busy}
              onClick={() => {
                setBusy(true)
                signupApi
                  .withdraw(stored.ticket)
                  .then(() => {
                    clear()
                    void navigate(nav.users(), { replace: true })
                  })
                  .catch(() => {
                    toast(t('web_signup_err_network'), { long: true })
                    refresh()
                  })
                  .finally(() => setBusy(false))
              }}
              data-signup-withdraw
            >
              {reset ? t('web_reset_cancel') : t('web_signup_withdraw')}
            </CalButton>
          </div>
        </SetupCard>
      )
    case 'choose-password':
      return (
        <ChoosePassword
          server={server}
          stored={stored}
          username={name}
          serverName={serverName}
          onStale={refresh}
          onFinished={() => {
            queryClient.removeQueries({ queryKey: SIGNUP_STATUS_KEY })
            void navigate(nav.home(), { replace: true })
          }}
        />
      )
    case 'link-expired':
      return (
        <SetupCard icon="lock" tone="muted" title={t('web_link_expired_title')} body={t('web_link_expired_body', { server: isolate(serverName) })} data-signup-view="link-expired">
          {s.linkAsked ? (
            <div className={styles.waitingRow} role="status">
              <CircularProgress size={18} />
              <span>{t('web_link_expired_sent')}</span>
            </div>
          ) : (
            <CalButton
              variant="filled"
              size={48}
              fullWidth
              disabled={busy}
              onClick={() => {
                setBusy(true)
                signupApi
                  .askNewLink(stored.ticket)
                  .catch(() => toast(t('web_signup_err_network'), { long: true }))
                  .finally(() => {
                    setBusy(false)
                    refresh()
                  })
              }}
              data-signup-ask-link
            >
              {t('web_link_expired_ask')}
            </CalButton>
          )}
          {back}
        </SetupCard>
      )
    case 'rejected':
      return (
        <SetupCard
          icon="info"
          tone="muted"
          title={reset ? t('web_reset_rejected_title') : t('web_signup_rejected_title')}
          body={reset ? t('web_reset_rejected_body', { server: isolate(serverName) }) : t('web_signup_rejected_body', { server: isolate(serverName) })}
          data-signup-view="rejected"
        >
          <CalButton
            className={styles.start}
            onClick={() => {
              clear()
              void navigate(nav.users(), { replace: true })
            }}
            data-signup-ok
          >
            {t('web_signup_ok')}
          </CalButton>
          {/* "Back to sign in" under the main button on every full card (designer, flow test G09), at the start edge
              like the OK it follows; the card stays */}
          <CalButton variant="link" className={styles.start} onClick={() => void navigate(nav.users())}>
            {t('web_signup_back')}
          </CalButton>
        </SetupCard>
      )
    case 'no-answer':
      return (
        <SetupCard icon="clock" tone="muted" title={t('web_signup_no_answer_title')} body={t('web_signup_no_answer_body')} data-signup-view="no-answer">
          <div className={f.actions}>
            <CalButton
              variant="filled"
              size={48}
              fullWidth
              onClick={() => {
                clear()
                // a reset asks again from its own page, with the same name
                if (reset) void navigate(nav.reset(stored.askedName), { replace: true })
              }}
              data-signup-ask-again
            >
              {t('web_signup_ask_again')}
            </CalButton>
            {back}
          </div>
        </SetupCard>
      )
    default:
      return null
  }
}
