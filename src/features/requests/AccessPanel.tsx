// Request content for someone with no Seerr account, in server mode (boards RQ-Access): ask for access with an optional note, wait (checked every minute), approved (opens the page), or declined (the owner's note, and when to ask again).
import { useEffect, useState } from 'react'
import { refreshSeerr } from '../../api/seerr'
import { isSeerrAccessError } from '../../api/seerrAccess'
import { useSession } from '../../api/session'
import { CalButton } from '../calendar/CalButton'
import { useTranslate } from '../common/useTranslate'
import { qcAskedAgo } from '../settings/qcPopupText'
import { AccessNoteField } from './AccessNoteField'
import { askAgainDay, canAskNow } from './accessText'
import { useAccessActions, useMyAccess } from './accessQueries'
import styles from './AccessPanel.module.css'
import { LoadingRows } from './LoadingRows'
import { RequestState } from './RequestState'
import { ServiceError } from './ServiceError'

/** How long "You can request now" shows before the page opens (designer: 1.5 s). */
const OPEN_AFTER_MS = 1500

export function AccessPanel() {
  const { t, locale } = useTranslate()
  const server = useSession()?.server.name ?? ''
  const mine = useMyAccess(true)
  const { ask, cancel } = useAccessActions()
  const [note, setNote] = useState('')
  const [now, setNow] = useState(() => Date.now())
  // an approval seen happen here opens the page; an old one (the account went away since) is a fresh start
  const [sawWaiting, setSawWaiting] = useState(false)
  if (mine.data?.state === 'waiting' && !sawWaiting) setSawWaiting(true)
  const m = mine.data?.state === 'approved' && !sawWaiting ? { ...mine.data, state: 'none' as const } : mine.data

  // "Asked 5 minutes ago" moves on by itself
  useEffect(() => {
    if (m?.state !== 'waiting') return
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [m?.state])

  // approved: "You can request now" for a moment, then the page reads the account again and opens
  const approved = m?.state === 'approved'
  useEffect(() => {
    if (!approved) return
    const id = setTimeout(() => void refreshSeerr(), OPEN_AFTER_MS)
    return () => clearTimeout(id)
  }, [approved])

  if (mine.isPending) return <LoadingRows />
  if (!m) return <ServiceError onRetry={() => void mine.refetch()} />

  const sendAsk = () =>
    ask.mutate(note, {
      onSuccess: () => setNote(''),
    })
  const askError = ask.error
    ? isSeerrAccessError(ask.error, 'too_soon')
      ? t('web_request_access_too_soon')
      : t('web_request_access_failed')
    : null

  switch (m.state) {
    case 'waiting':
      return (
        <RequestState icon="clock" tone="link" title={t('web_request_access_waiting_title')} body={t('web_request_access_waiting_body', { server })} state="access-waiting">
          <div className={styles.column}>
            <span className={styles.asked} data-request-access-asked>
              <span className={styles.spinner} aria-hidden />
              {t('web_request_access_asked_ago', { when: qcAskedAgo(Date.parse(m.at ?? ''), now, locale) })}
            </span>
            <CalButton className={styles.cancel} disabled={cancel.isPending} onClick={() => cancel.mutate()} data-request-access-cancel>
              {t('web_request_access_cancel')}
            </CalButton>
          </div>
        </RequestState>
      )
    case 'approved':
      return (
        <RequestState icon="check" tone="ok" title={t('web_request_access_ok_title')} state="access-approved">
          <span className={styles.asked}>
            <span className={styles.spinner} aria-hidden />
            {t('web_request_access_ok_body')}
          </span>
        </RequestState>
      )
    case 'declined': {
      const open = canAskNow(m, now)
      return (
        <RequestState icon="info" title={t('web_request_access_no_title')} body={t('web_request_access_no_body')} state="access-declined">
          <div className={styles.column}>
            {m.ownerNote && (
              <span className={styles.ownerNote} dir="auto" data-request-access-owner-note>
                {t('web_request_access_owner_note', { note: m.ownerNote })}
              </span>
            )}
            {!open && m.canAskAgainAt && <span className={styles.small}>{t('web_request_access_again_on', { day: askAgainDay(m.canAskAgainAt, locale) })}</span>}
            {open && <AccessNoteField value={note} onChange={setNote} disabled={ask.isPending} />}
            <CalButton disabled={!open || ask.isPending} onClick={sendAsk} data-request-access-again>
              {t('web_request_access_again')}
            </CalButton>
            {askError && <span className={styles.error} role="alert">{askError}</span>}
          </div>
        </RequestState>
      )
    }
    default:
      return (
        <RequestState icon="key" tone="link" title={t('web_request_access_title')} body={t('web_request_access_body')} state="access-ask">
          <div className={styles.column}>
            <AccessNoteField value={note} onChange={setNote} disabled={ask.isPending} />
            <CalButton variant="filled" disabled={ask.isPending} onClick={sendAsk} data-request-access-ask>
              {t('web_request_access_ask')}
            </CalButton>
            {askError && <span className={styles.error} role="alert">{askError}</span>}
          </div>
        </RequestState>
      )
  }
}
