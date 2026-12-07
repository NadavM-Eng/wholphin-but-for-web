// The "Customise" dialog of the quick actions (board S-Overview-Users): one list, tick the ones to show and order them with ↑ and ↓.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AdminButton } from '../ui/AdminButton'
import { CheckBox } from '../ui/CheckBox'
import { QUICK_ACTIONS, quickActionById } from './quickActions'
import styles from './QuickActionsRow.module.css'
import { AdminDialog } from '../ui/AdminDialog'

export type QuickActionsDialogProps = {
  open: boolean
  /** The ids shown now, in order. */
  chosen: readonly string[]
  onClose: () => void
  onSave: (ids: string[]) => void
}

/** One list (board S-Overview-Users): the shown actions first, in their order, with ↑ and ↓; the others after them, unticked. */
export function customiseRows(draft: readonly string[], all: readonly string[]): { id: string; shown: boolean }[] {
  return [...draft.filter((id) => all.includes(id)).map((id) => ({ id, shown: true })), ...all.filter((id) => !draft.includes(id)).map((id) => ({ id, shown: false }))]
}

/** The form lives in its own component so it starts from the saved choice every time the dialog opens. */
function CustomiseForm({ chosen, onClose, onSave }: Omit<QuickActionsDialogProps, 'open'>) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<string[]>([...chosen])
  const rows = customiseRows(draft, QUICK_ACTIONS.map((a) => a.id))
  const move = (id: string, by: -1 | 1) => {
    const i = draft.indexOf(id)
    const j = i + by
    if (i < 0 || j < 0 || j >= draft.length) return
    const next = [...draft]
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    setDraft(next)
  }
  return (
    <div className={styles.dialog}>
      <h2 className={styles.dialogTitle}>{t('web_admin_shell_qa_customise_title')}</h2>
      <p className={styles.dialogHelp}>{t('web_admin_shell_qa_customise_help')}</p>
      <ul className={styles.customList} aria-label={t('web_admin_shell_qa_customise_show')}>
        {rows.map(({ id, shown }) => {
          const a = quickActionById(id)
          if (!a) return null
          const at = draft.indexOf(id)
          const label = t(a.labelKey)
          return (
            <li key={id} className={styles.customRow} data-admin-quick-row={id}>
              <CheckBox checked={shown} onChange={(on) => setDraft(on ? [...draft, id] : draft.filter((x) => x !== id))} className={styles.customCheck}>
                {label}
              </CheckBox>
              {shown && (
                <span className={styles.moves}>
                  <button type="button" className={styles.move} aria-label={t('web_admin_shell_qa_move_up', { p1: label })} data-tip={t('web_admin_shell_qa_move_up', { p1: label })} disabled={at === 0} onClick={() => move(id, -1)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6 15l6-6 6 6" />
                    </svg>
                  </button>
                  <button type="button" className={styles.move} aria-label={t('web_admin_shell_qa_move_down', { p1: label })} data-tip={t('web_admin_shell_qa_move_down', { p1: label })} disabled={at === draft.length - 1} onClick={() => move(id, 1)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </button>
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <div className={styles.dialogButtons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_api_cancel')}
        </AdminButton>
        <AdminButton kind="primary" onClick={() => onSave(draft)} data-admin-quick-save>
          {t('web_admin_kit_save')}
        </AdminButton>
      </div>
    </div>
  )
}

export function QuickActionsDialog({ open, chosen, onClose, onSave }: QuickActionsDialogProps) {
  const { t } = useTranslation()
  return (
    <AdminDialog open={open} onClose={onClose} label={t('web_admin_shell_qa_customise_title')} size="form">
      {open && <CustomiseForm chosen={chosen} onClose={onClose} onSave={onSave} />}
    </AdminDialog>
  )
}
