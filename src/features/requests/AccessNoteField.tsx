// The optional note of an ask for access ("Anything to add?"), a few lines with a counter up to 200; used by the panel and the ask dialog.
import { useId } from 'react'
import { ACCESS_NOTE_MAX } from '../../api/seerrAccess'
import { useTranslate } from '../common/useTranslate'
import { ltr } from './requestText'
import styles from './AccessNoteField.module.css'

export function AccessNoteField({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const { t } = useTranslate()
  const id = useId()
  return (
    <label className={styles.field} htmlFor={id}>
      <span className={styles.label}>{t('web_request_access_note')}</span>
      <textarea
        id={id}
        className={styles.input}
        value={value}
        maxLength={ACCESS_NOTE_MAX}
        rows={3}
        dir="auto"
        disabled={disabled}
        placeholder={t('web_request_access_note_ph')}
        onChange={(e) => onChange(e.target.value)}
        data-focusable
        data-request-access-note
      />
      <span className={styles.count} aria-hidden>
        {ltr(`${[...value].length} / ${ACCESS_NOTE_MAX}`)}
      </span>
    </label>
  )
}
