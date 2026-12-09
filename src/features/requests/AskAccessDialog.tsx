// "Ask for access" for someone whose Seerr account may browse but not request, in server mode (board RQ-No-Permission): a small dialog with one sentence, the optional note, Cancel and Ask for access.
import clsx from 'clsx'
import { useState } from 'react'
import { isSeerrAccessError } from '../../api/seerrAccess'
import { useSession } from '../../api/session'
import { Dialog } from '../../ui'
import { CalButton } from '../calendar/CalButton'
import cal from '../calendar/calendar.module.css'
import { useTranslate } from '../common/useTranslate'
import { AccessNoteField } from './AccessNoteField'
import styles from './AskAccessDialog.module.css'
import { useAccessActions } from './accessQueries'
import req from './requests.module.css'

export function AskAccessDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslate()
  return (
    <Dialog open={open} onClose={onClose} variant="basic" label={t('web_request_access_dialog_title')} className={clsx(cal.cal, req.req, styles.dialog)}>
      {open && <AskBody onClose={onClose} />}
    </Dialog>
  )
}

function AskBody({ onClose }: { onClose: () => void }) {
  const { t } = useTranslate()
  const server = useSession()?.server.name ?? ''
  const { ask } = useAccessActions()
  const [note, setNote] = useState('')
  const error = ask.error ? (isSeerrAccessError(ask.error, 'too_soon') ? t('web_request_access_too_soon') : t('web_request_access_failed')) : null
  return (
    <div className={styles.body} data-request-access-dialog>
      <h2 className={styles.title}>{t('web_request_access_dialog_title')}</h2>
      <p className={styles.text}>{t('web_request_access_dialog_body', { server })}</p>
      <AccessNoteField value={note} onChange={setNote} disabled={ask.isPending} />
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <CalButton onClick={onClose}>{t('cancel')}</CalButton>
        <CalButton variant="filled" disabled={ask.isPending} onClick={() => ask.mutate(note, { onSuccess: onClose })} data-request-access-send>
          {t('web_request_access_ask')}
        </CalButton>
      </div>
    </div>
  )
}
