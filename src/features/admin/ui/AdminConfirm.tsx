// An admin confirmation (K-Dialogs): what will happen in a sentence, quiet Cancel and the action; a danger one has the red warning icon and a filled red button, starts on Cancel, and when data is lost asks for the name to be typed (the button waits until it matches).
import { useId, useState, type ReactNode } from 'react'
import { AdminButton } from './AdminButton'
import { AdminDialog, type AdminDialogIcon } from './AdminDialog'
import styles from './AdminConfirm.module.css'
import { TextInput } from './TextInput'

export interface AdminConfirmProps {
  open: boolean
  title: string
  body?: ReactNode
  cancelLabel: string
  confirmLabel: string
  onCancel: () => void
  onConfirm: () => void
  tone?: 'default' | 'danger'
  /** The confirm button stays disabled until `phrase` is typed; `label` is the field's label (the phrase in it is shown bold). */
  typedConfirm?: { phrase: string; label: string; placeholder?: string }
  /** The action runs: the button shows it, nothing closes the dialog. */
  busy?: boolean
  icon?: AdminDialogIcon
  /** More content under the sentence (a list of what stops, a field). */
  children?: ReactNode
  marker?: string
}

const matches = (typed: string, phrase: string) => typed.trim().toLowerCase() === phrase.trim().toLowerCase()

function Label({ text, phrase }: { text: string; phrase: string }) {
  const at = phrase ? text.indexOf(phrase) : -1
  if (at < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, at)}
      <strong>{phrase}</strong>
      {text.slice(at + phrase.length)}
    </>
  )
}

export function AdminConfirm(props: AdminConfirmProps) {
  return props.open ? <ConfirmBody {...props} /> : null
}

function ConfirmBody({ open, title, body, cancelLabel, confirmLabel, onCancel, onConfirm, tone = 'default', typedConfirm, busy, icon, children, marker }: AdminConfirmProps) {
  const [typed, setTyped] = useState('')
  const fieldId = useId()
  const danger = tone === 'danger'
  const ready = !typedConfirm || matches(typed, typedConfirm.phrase)
  return (
    <AdminDialog
      open={open}
      onClose={onCancel}
      title={title}
      icon={icon ?? (danger ? 'danger' : undefined)}
      busy={busy}
      marker={marker ?? 'admin-confirm'}
      // a danger dialog starts on Cancel (or on the name field when one must be typed)
      initialFocus={danger && !typedConfirm ? () => document.querySelector<HTMLElement>('[data-admin-confirm-cancel]') : undefined}
      buttons={
        <>
          <AdminButton kind="text" onClick={onCancel} disabled={busy} data-admin-confirm-cancel>
            {cancelLabel}
          </AdminButton>
          <AdminButton kind={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={!ready || busy} loading={busy} data-admin-confirm-ok>
            {confirmLabel}
          </AdminButton>
        </>
      }
    >
      {body != null && body !== '' && (
        // the page's direction: a sentence that starts with a Latin name stays a Hebrew sentence (audit F22)
        <p className={styles.body}>{body}</p>
      )}
      {children}
      {typedConfirm && (
        <label className={styles.typed} htmlFor={fieldId}>
          <span className={styles.typedLabel}>
            <Label text={typedConfirm.label} phrase={typedConfirm.phrase} />
          </span>
          <TextInput id={fieldId} label={typedConfirm.label} value={typed} onChange={setTyped} placeholder={typedConfirm.placeholder} width="full" data-admin-confirm-typed />
        </label>
      )}
    </AdminDialog>
  )
}
