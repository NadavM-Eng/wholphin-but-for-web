// /reset?name=…: "Forgot your password?" The phone first (Quick Connect, when the server has it on), then a request to whoever runs the server (when resets are open), else "ask them".
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { getAppConfig } from '../../api/config'
import { BUSY_SERVER_TIMEOUT_MS, getQuickConnectEnabled } from '../../api/session'
import { sameName, signupAvailable } from '../../api/signup'
import { LoadingScreen } from '../../app/LoadingScreen'
import { nav } from '../../app/nav'
import { CircularProgress } from '../../ui'
import { CalButton } from '../calendar/CalButton'
import f from './formFields.module.css'
import { OtherRequestNotice } from './OtherRequestNotice'
import { PhoneFirst } from './PhoneFirst'
import { ResetAskForm } from './ResetAskForm'
import { SetupCard } from './SetupCard'
import styles from './SignUpPage.module.css'
import { readStoredRequest } from './signupStore'
import { SIGNUP_INFO_KEY, useSignupInfo } from './useSignupQueries'
import { useSetupServer } from './useSetupServer'
import { Wordmark } from './Wordmark'

const isolate = (s: string) => `⁨${s}⁩`

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

export default function ForgotPasswordPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [params] = useSearchParams()
  const name = (params.get('name') ?? '').slice(0, 64)
  // a circle was pressed: its id (the pop-up matches on it); a typed name goes as typed
  const personId = /^[0-9a-f-]{32,36}$/i.test(params.get('id') ?? '') ? params.get('id') : null
  const person = personId ? { userId: personId } : name ? { name } : null
  const { server, presetPending } = useSetupServer()
  const info = useSignupInfo()
  const [asking, setAsking] = useState(false)
  // the stored request is read on every render: the notice below clears it, then this re-renders the page
  const [, setCleared] = useState(0)
  const onCleared = useCallback(() => setCleared((n) => n + 1), [])
  const qc = useQuery({
    queryKey: ['setup', server?.id ?? null, 'quickConnectEnabled'],
    // a busy server answers late: wait as long as for the people list
    queryFn: () => getQuickConnectEnabled(server!, BUSY_SERVER_TIMEOUT_MS),
    enabled: !!server,
    staleTime: 30_000,
  })

  // A reset already sent from this browser for this same name: its own page shows how it stands. Any other request it
  // still waits on holds the new one back, and the page says so with Cancel right there (owner), not in silence.
  const waiting = readStoredRequest()
  if (waiting?.kind === 'reset' && (!name.trim() || (waiting.askedName && sameName(waiting.askedName, name)))) return <Navigate to={nav.signup()} replace />
  const other = waiting && signupAvailable() ? waiting : null
  if (presetPending) return <LoadingScreen />
  if (!server) return <Navigate to={nav.servers(nav.reset(name, personId))} replace />
  const serverName = server.name ?? getAppConfig().serverName ?? hostOf(server.url)
  const resetOpen = signupAvailable() && info.data?.resetOpen === true
  const back = (
    <CalButton variant="link" className={f.center} onClick={() => void navigate(nav.users())}>
      {t('web_reset_back')}
    </CalButton>
  )
  const askOrClosed = other && resetOpen ? (
    <OtherRequestNotice stored={other} onCleared={onCleared} />
  ) : resetOpen ? (
    <CalButton size={48} fullWidth onClick={() => setAsking(true)} data-reset-ask>
      {t('web_reset_ask')}
    </CalButton>
  ) : (
    <p className={f.note} data-reset-closed>
      {t('web_reset_closed', { server: isolate(serverName) })}
    </p>
  )

  let content
  if (qc.isPending || (signupAvailable() && info.isPending)) {
    content = (
      <div className={styles.loading}>
        <CircularProgress size={40} label={t('loading')} />
      </div>
    )
  } else if (asking && resetOpen && info.data) {
    content = (
      <ResetAskForm
        info={info.data}
        initialName={name}
        serverName={serverName}
        onSent={() => void navigate(nav.signup(), { replace: true })}
        onClosed={() => {
          setAsking(false)
          void queryClient.invalidateQueries({ queryKey: SIGNUP_INFO_KEY })
        }}
      />
    )
  } else if (qc.data === true) {
    content = (
      <SetupCard wide title={t('web_reset_title')} data-signup-view="reset-first">
        <PhoneFirst server={server} person={person} onSignedIn={() => void navigate(nav.home(), { replace: true })} />
        <div className={f.actions}>
          <span className={styles.noPhone}>{t('web_reset_no_phone')}</span>
          {askOrClosed}
          {back}
        </div>
      </SetupCard>
    )
  } else if (resetOpen && info.data) {
    // no Quick Connect on this server: straight to the request
    content = (
      <ResetAskForm
        info={info.data}
        initialName={name}
        serverName={serverName}
        onSent={() => void navigate(nav.signup(), { replace: true })}
        onClosed={() => void queryClient.invalidateQueries({ queryKey: SIGNUP_INFO_KEY })}
      />
    )
  } else {
    content = (
      <SetupCard icon="key" tone="muted" title={t('web_reset_title')} data-signup-view="reset-closed">
        {askOrClosed}
        {back}
      </SetupCard>
    )
  }

  return (
    <div className={styles.page} data-reset-page>
      <Wordmark />
      <div className={styles.column}>{content}</div>
    </div>
  )
}
