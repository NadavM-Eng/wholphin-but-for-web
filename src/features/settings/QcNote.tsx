// A short note where the sign-in request card was: that device is signed in, nothing was signed in, it ended on another device, or the requests are paused; with Close.
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { CalButton } from '../calendar/CalButton'
import styles from './QcRequestCard.module.css'

export type QcNoteKind = 'approved' | 'notme' | 'elsewhere_approved' | 'elsewhere_notme' | 'paused'

export function QcNote({ text, focus, onClose, kind }: { text: string; focus: boolean; onClose: () => void; kind: QcNoteKind }) {
  const { t } = useTranslation()
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (focus) closeRef.current?.focus({ preventScroll: true })
  }, [focus])
  return (
    <div className={styles.note} role="status" data-qc-note={kind}>
      <p className={styles.noteText}>{text}</p>
      <CalButton size={32} onClick={onClose} ref={closeRef} data-qc-note-close>
        {t('web_qc_popup_close')}
      </CalButton>
    </div>
  )
}
