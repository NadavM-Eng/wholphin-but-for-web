// A row's tag list in design D's quiet style: the tags as text (each removable), "None" when empty, and "Add tag" that opens a small field (Enter adds, Escape closes).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RowAction, RowValue } from './FormRow'
import { TextInput } from './TextInput'
import styles from './TagRow.module.css'

export type TagRowProps = {
  value: readonly string[]
  onChange: (next: string[]) => void
  /** Accessible name of the field and the list. */
  label: string
  noneLabel: string
  addLabel: string
  /** "Remove the tag {{p1}}" with the tag filled in. */
  removeLabel: (tag: string) => string
}

export function TagRow({ value, onChange, label, noneLabel, addLabel, removeLabel }: TagRowProps) {
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const add = () => {
    const tag = text.trim()
    if (tag && !value.some((v) => v.toLocaleLowerCase() === tag.toLocaleLowerCase())) onChange([...value, tag])
    setText('')
  }
  return (
    <span className={styles.row} role="group" aria-label={label}>
      {value.length === 0 && !adding && <RowValue>{noneLabel}</RowValue>}
      {value.map((tag) => (
        <span key={tag} className={styles.tag} dir="auto">
          {tag}
          <button type="button" className={styles.remove} aria-label={removeLabel(tag)} data-tip={removeLabel(tag)} onClick={() => onChange(value.filter((v) => v !== tag))} data-focusable>
            ×
          </button>
        </span>
      ))}
      {adding ? (
        <span
          className={styles.field}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              setAdding(false)
              setText('')
            }
          }}
        >
          <TextInput value={text} onChange={setText} label={label} width={160} autoFocus placeholder={addLabel} />
          <RowAction onClick={add} disabled={!text.trim()}>
            {t('web_admin_kit_add')}
          </RowAction>
        </span>
      ) : (
        <RowAction onClick={() => setAdding(true)}>{addLabel}</RowAction>
      )}
    </span>
  )
}
