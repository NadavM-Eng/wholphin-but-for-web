// Request content for a Seerr account that may browse but not request, in server mode (board RQ-No-Permission): the quiet note under the search, what the row buttons do instead of Request (open the ask dialog), and the page opening once approved.
import { useEffect, useState, type ReactNode } from 'react'
import { refreshSeerr } from '../../api/seerr'
import { CalIcon } from '../calendar/CalIcon'
import { useTranslate } from '../common/useTranslate'
import styles from './AccessPanel.module.css'
import { askAgainDay, canAskNow } from './accessText'
import { AskAccessDialog } from './AskAccessDialog'
import { useMyAccess } from './accessQueries'

export interface BrowseOnlyAccess {
  /** The note under the search; null when the account may request. */
  note: ReactNode
  /** What a row's Request button does instead (opens the dialog); null while the ask waits or cannot be made. */
  ask: (() => void) | null
  /** Why Request is disabled when it cannot be asked for (waiting, or declined until a day). */
  reason: string | null
  dialog: ReactNode
}

export function useBrowseOnlyAccess(browseOnly: boolean): BrowseOnlyAccess {
  const { t, locale } = useTranslate()
  const fetched = useMyAccess(browseOnly).data
  // an approval seen happen here reads the account again; an old one (permission taken away since) is a fresh start
  const [sawWaiting, setSawWaiting] = useState(false)
  if (fetched?.state === 'waiting' && !sawWaiting) setSawWaiting(true)
  const mine = fetched?.state === 'approved' && !sawWaiting ? { ...fetched, state: 'none' as const } : fetched
  const [open, setOpen] = useState(false)
  // read once per mount: a declined person's day to ask again is days away, not seconds
  const [now] = useState(() => Date.now())
  const approved = browseOnly && mine?.state === 'approved'

  // approved: the account is read again, and the page offers Request
  useEffect(() => {
    if (!approved) return
    const id = setTimeout(() => void refreshSeerr(), 1500)
    return () => clearTimeout(id)
  }, [approved])

  if (!browseOnly) return { note: null, ask: null, reason: null, dialog: null }

  const state = mine?.state ?? 'none'
  const askable = mine ? canAskNow(mine, now) : true
  const text =
    state === 'waiting'
      ? t('web_request_access_waiting_short')
      : state === 'approved'
        ? t('web_request_access_ok_title')
        : state === 'declined' && !askable && mine?.canAskAgainAt
          ? `${t('web_request_access_no_title')}. ${t('web_request_access_again_on', { day: askAgainDay(mine.canAskAgainAt, locale) })}`
          : t('web_request_access_browse_only')
  const icon = state === 'waiting' ? 'clock' : state === 'approved' ? 'check' : 'key'
  const note = (
    <div className={styles.note} role="note" data-request-access-browse={state}>
      <span className={state === 'approved' ? styles.noteIconOk : styles.noteIcon}>
        <CalIcon name={icon} size={20} strokeWidth={1.8} />
      </span>
      <span>
        {text}
        {state === 'declined' && mine?.ownerNote && (
          <span className={styles.noteOwner} dir="auto">
            {t('web_request_access_owner_note', { note: mine.ownerNote })}
          </span>
        )}
      </span>
    </div>
  )
  const canOpen = askable && state !== 'waiting' && state !== 'approved'
  return {
    note,
    ask: canOpen ? () => setOpen(true) : null,
    reason: canOpen ? null : text,
    dialog: <AskAccessDialog open={open} onClose={() => setOpen(false)} />,
  }
}
