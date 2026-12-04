// A list of short text values shown as removable tags, with one field to add more (Enter or a comma adds).
import clsx from 'clsx'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TextField } from '../../../ui/inputs/TextField'
import { inputArrowExit } from '../../../ui/lib/fieldArrowExit'
import { moveFocus } from '../../../app/spatialNav'
import { AdminButton } from './AdminButton'
import { addTags } from './listOps'
import styles from './TagInput.module.css'

export type TagInputProps = {
  value: readonly string[]
  onChange: (value: string[]) => void
  /** Accessible name of the field. */
  label: string
  placeholder?: string
  /** A tag it refuses is not added and the field keeps the text, marked invalid. */
  validate?: (tag: string) => boolean
  disabled?: boolean
  className?: string
}

export function TagInput({ value, onChange, label, placeholder, validate, disabled, className }: TagInputProps) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [invalid, setInvalid] = useState(false)

  const commit = (raw: string) => {
    const { tags, rejected } = addTags(value, raw, validate)
    if (tags.length !== value.length) onChange(tags)
    setText(rejected.join(', '))
    setInvalid(rejected.length > 0)
  }

  return (
    <div className={clsx(styles.wrap, className)}>
      {value.length > 0 && (
        <ul className={styles.tags} aria-label={label}>
          {value.map((tag) => (
            <li key={tag} className={styles.tag}>
              <span className={styles.tagText}>{tag}</span>
              <button
                type="button"
                className={styles.remove}
                aria-label={t('web_admin_kit_remove', { p1: tag })}
                aria-disabled={disabled || undefined}
                data-focusable
                onClick={() => !disabled && onChange(value.filter((v) => v !== tag))}
              >
                <span className={styles.x} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div
        className={styles.add}
        onKeyDown={(e) => {
          if (e.key === ',') {
            e.preventDefault()
            commit(text)
          } else if (e.key === 'Backspace' && text === '' && value.length > 0 && !disabled) {
            onChange(value.slice(0, -1))
          } else {
            const dir = inputArrowExit(e)
            if (dir && moveFocus(dir)) e.preventDefault()
          }
        }}
      >
        <TextField
          variant="box"
          value={text}
          onChange={(v) => {
            setText(v)
            setInvalid(false)
          }}
          onSubmit={commit}
          label={label}
          placeholder={placeholder}
          disabled={disabled}
          invalid={invalid}
          autoComplete="off"
          spellCheck={false}
        />
        <AdminButton kind="outline" disabled={disabled || text.trim() === ''} onClick={() => commit(text)}>
          {t('web_admin_kit_tag_add')}
        </AdminButton>
      </div>
    </div>
  )
}
