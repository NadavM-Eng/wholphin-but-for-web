// The Request content page (/requests, web only): search Seerr for films and shows and request them here, never on Seerr's own site; with nothing typed it lists "Your requests". Every state of the R-* boards.
import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
import { useTranslate } from '../common/useTranslate'
import { useSearchParams } from 'react-router'
import { refreshSeerr, useSeerrSession } from '../../api/seerr'
import { seerrViaServer } from '../../api/seerr/client'
import { clearBackdrop } from '../../app/backdrop'
import { CalButton } from '../calendar/CalButton'
import cal from '../calendar/calendar.module.css'
import { SeerrLinkDialog } from '../discover/SeerrLinkDialog'
import { AccessPanel } from './AccessPanel'
import { ConnectForm } from './ConnectForm'
import { KindSwitch, type RequestKind } from './KindSwitch'
import { LinkedRequests } from './LinkedRequests'
import { LoadingRows } from './LoadingRows'
import { quotaText, quotaView } from './quota'
import { useQuota } from './requestQueries'
import req from './requests.module.css'
import { RequestSearchField } from './RequestSearchField'
import styles from './RequestsPage.module.css'
import { RequestState } from './RequestState'
import { ServiceError } from './ServiceError'
import { useDebouncedValue } from './useDebouncedValue'

const kindFrom = (v: string | null): RequestKind => (v === 'movie' || v === 'tv' ? v : 'all')

export default function RequestsPage() {
  const { t } = useTranslate()
  const seerr = useSeerrSession()
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState(() => params.get('q') ?? '')
  const q = useDebouncedValue(text.trim())
  const kind = kindFrom(params.get('kind'))
  const inputRef = useRef<HTMLInputElement | null>(null)

  // the page shows no backdrop: the previous page's picture must not stay behind it
  useEffect(() => clearBackdrop(), [])

  // ?q= follows the settled search and ?kind= the switch; replaced, so Back leaves the page instead of undoing keystrokes
  const urlQ = params.get('q') ?? ''
  useEffect(() => {
    if (urlQ === q) return
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (q) next.set('q', q)
        else next.delete('q')
        return next
      },
      { replace: true, preventScrollReset: true },
    )
    // urlQ is only compared
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, setParams])
  const setKind = (k: RequestKind) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (k === 'all') next.delete('kind')
        else next.set('kind', k)
        return next
      },
      { replace: true, preventScrollReset: true },
    )

  const linked = seerr.status === 'linked'
  const f = seerr.flags
  // server mode, browse only: no allowance line (board RQ-No-Permission)
  const mayRequest = !seerrViaServer() || f.requestMovieEnabled || f.request4kMovieEnabled || f.requestTvEnabled || f.request4kTvEnabled
  const quota = useQuota()
  const line = linked && mayRequest ? quotaText(quotaView(quota.data), t) : null

  return (
    <div className={clsx(cal.cal, req.req, styles.page)} data-requests-page>
      <header className={styles.header}>
        <h1 className={styles.title}>{t('web_request_title')}</h1>
        <div className={styles.searchRow}>
          <RequestSearchField value={text} onChange={setText} inputRef={inputRef} />
          <KindSwitch value={kind} onChange={setKind} />
        </div>
        {line && (
          <p className={styles.quota} data-request-quota>
            {line}
          </p>
        )}
      </header>
      <div className={styles.list}>
        <Body q={q} kind={kind} />
      </div>
    </div>
  )
}

/** What shows under the search field for the person's Seerr connection. */
function Body({ q, kind }: { q: string; kind: RequestKind }) {
  const { t } = useTranslate()
  const seerr = useSeerrSession()
  const [again, setAgain] = useState(false)
  const [dialog, setDialog] = useState(false)

  switch (seerr.status) {
    case 'checking':
      return <LoadingRows />
    case 'unavailable':
    case 'error':
      if (seerr.status === 'unavailable' && !seerr.error) return <RequestState icon="info" title={t('web_request_unavailable')} state="unavailable" />
      return <ServiceError onRetry={() => void refreshSeerr()} />
    case 'notLinked':
      return <ConnectForm />
    case 'expired': {
      const method = seerr.link?.method ?? 'jellyfin'
      if (again && method === 'jellyfin') return <ConnectForm again />
      return (
        <>
          <RequestState icon="link" title={t('web_request_expired')} body={t('web_request_expired_body')} state="expired">
            <CalButton variant="filled" onClick={() => (method === 'jellyfin' ? setAgain(true) : setDialog(true))} data-request-reconnect>
              {t('web_request_reconnect')}
            </CalButton>
          </RequestState>
          <SeerrLinkDialog open={dialog} method={method} onClose={() => setDialog(false)} />
        </>
      )
    }
    case 'linked':
      return <LinkedRequests q={q} kind={kind} />
    // server mode (docs/spec/auth/seerr-no-sign-in-plan.md): no Seerr account yet, or an account that may not request
    case 'noAccount':
      return <AccessPanel />
    case 'notEligible':
      return <RequestState icon="info" title={t('web_request_access_not_eligible_title')} body={t('web_request_access_not_eligible_body')} state="not-eligible" />
  }
}
