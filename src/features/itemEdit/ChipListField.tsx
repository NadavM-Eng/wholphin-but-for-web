// A labelled list of short texts (genres, tags, studios): the entries as removable chips, plus a box and Add button for a new one.
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, MaterialIcon, TextField } from '../../ui'
import styles from './ItemEdit.module.css'
import { cleanList } from './metadataModel'

export function ChipListField({ label, values, onChange }: { label: string; values: string[]; onChange: (values: string[]) => void }) {
  const { t } = useTranslation()
  const id = useId()
  const [text, setText] = useState('')
  const add = () => {
    if (!text.trim()) return
    onChange(cleanList([...values, text]))
    setText('')
  }
  return (
    <div className={styles.field} role="group" aria-labelledby={id}>
      <span className={styles.label} id={id}>
        {label}
      </span>
      {values.length > 0 && (
        <div className={styles.chips}>
          {values.map((v) => (
            <span key={v} className={styles.chip} dir="auto">
              {v}
              <button type="button" className={styles.chipRemove} data-focusable aria-label={t('web_item_edit_remove', { p1: v })} onClick={() => onChange(values.filter((x) => x !== v))}>
                <MaterialIcon name="close" size={18} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className={styles.row}>
        <TextField variant="box" label={label} value={text} onChange={setText} onSubmit={add} className={styles.grow} />
        <Button onClick={add} disabled={!text.trim()}>
          {t('web_item_edit_add')}
        </Button>
      </div>
    </div>
  )
}
