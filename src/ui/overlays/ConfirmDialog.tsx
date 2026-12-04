import { useState } from 'react'
import { Button } from '../buttons/Button'
import { TextField } from '../inputs/TextField'
import { TextButton } from '../buttons/TextButton'
import { MaterialIcon } from '../icons/MaterialIcon'
import styles from './ConfirmDialog.module.css'
import { Dialog } from './Dialog'

export type ConfirmDialogProps = {
  open: boolean
  title: string
  body?: string | null
  cancelLabel: string
  confirmLabel: string
  onCancel: () => void
  onConfirm: () => void
  /** Body text color (upstream `bodyColor`, onSurface by default). */
  bodyColor?: string
  /**
   * `delete`: upstream `ConfirmDeleteDialog` (`Dialogs.kt:527-596`): `title` is the small heading
   * ("Delete item", titleMedium), `body` the item name (titleLarge), Cancel (72dp) and a Confirm button
   * with a red delete icon, 32dp apart, 3dp elevation.
   */
  variant?: 'confirm' | 'delete'
  /** Web-only (admin panel): the confirm button stays disabled until `phrase` is typed into a field named `label`. */
  typedConfirm?: { phrase: string; label: string; placeholder?: string }
  /** Web-only (admin panel): `danger` draws the confirm button in the error colour. */
  tone?: 'default' | 'danger'
}

/** Whether what was typed matches the phrase (surrounding spaces and letter case do not matter). */
function typedPhraseMatches(typed: string, phrase: string): boolean {
  return typed.trim().toLowerCase() === phrase.trim().toLowerCase()
}

/** Upstream `ConfirmDialog` (`Dialogs.kt:437-525`): BasicDialog, 16dp padding, 8dp gap, centered titleLarge. */
export function ConfirmDialog({
  open,
  title,
  body,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
  bodyColor,
  variant = 'confirm',
  typedConfirm,
  tone = 'default',
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('')
  const [wasOpen, setWasOpen] = useState(open)
  if (wasOpen !== open) {
    setWasOpen(open)
    if (!open) setTyped('')
  }
  const locked = typedConfirm != null && !typedPhraseMatches(typed, typedConfirm.phrase)
  if (variant === 'delete') {
    return (
      <Dialog open={open} onClose={onCancel} variant="basic" elevation={3} label={title}>
        <div className={styles.deleteColumn}>
          <p className={styles.deleteHeading}>{title}</p>
          {body && <p className={styles.deleteName}>{body}</p>}
          <div className={styles.deleteButtons}>
            <Button onClick={onCancel} className={styles.fixedWidth}>
              {cancelLabel}
            </Button>
            <Button onClick={onConfirm}>
              <span className={styles.confirmInner}>
                <MaterialIcon name="delete" color="var(--fx-delete-red)" />
                {confirmLabel}
              </span>
            </Button>
          </div>
        </div>
      </Dialog>
    )
  }
  return (
    <Dialog open={open} onClose={onCancel} variant="basic" elevation={1} label={title}>
      <div className={styles.column}>
        <p className={styles.title}>{title}</p>
        {body && (
          <p className={styles.body} style={bodyColor ? { color: bodyColor } : undefined}>
            {body}
          </p>
        )}
        {typedConfirm && (
          <TextField
            variant="box"
            value={typed}
            onChange={setTyped}
            onSubmit={() => !locked && onConfirm()}
            label={typedConfirm.label}
            placeholder={typedConfirm.placeholder ?? typedConfirm.phrase}
            autoComplete="off"
            spellCheck={false}
            className={styles.typed}
          />
        )}
        <div className={styles.buttons}>
          <TextButton onClick={onCancel}>{cancelLabel}</TextButton>
          <TextButton
            onClick={onConfirm}
            disabled={locked}
            className={tone === 'danger' ? styles.danger : undefined}
          >
            {confirmLabel}
          </TextButton>
        </div>
      </div>
    </Dialog>
  )
}
