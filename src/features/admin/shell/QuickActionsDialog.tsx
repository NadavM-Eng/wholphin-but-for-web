// The "Customise" dialog of the quick actions: tick the ones to show, then order them with up and down buttons.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../../../ui/overlays/Dialog'
import { AdminButton } from '../ui/AdminButton'
import { CheckList } from '../ui/CheckList'
import { OrderedList } from '../ui/OrderedList'
import { QUICK_ACTIONS, quickActionById } from './quickActions'
import styles from './QuickActionsRow.module.css'

export type QuickActionsDialogProps = {
  open: boolean
  /** The ids shown now, in order. */
  chosen: readonly string[]
  onClose: () => void
  onSave: (ids: string[]) => void
}

/** The form lives in its own component so it starts from the saved choice every time the dialog opens. */
function CustomiseForm({ chosen, onClose, onSave }: Omit<QuickActionsDialogProps, 'open'>) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<string[]>([...chosen])
  const items = QUICK_ACTIONS.map((a) => ({ value: a.id, label: t(a.labelKey) }))
  const ordered = draft.flatMap((id) => {
    const a = quickActionById(id)
    return a ? [{ id: a.id, label: t(a.labelKey) }] : []
  })
  return (
    <div className={styles.dialog}>
      <h2 className={styles.dialogTitle}>{t('web_admin_shell_qa_customise_title')}</h2>
      <p className={styles.dialogHelp}>{t('web_admin_shell_qa_customise_help')}</p>
      <CheckList items={items} value={draft} onChange={setDraft} label={t('web_admin_shell_qa_customise_show')} column />
      {ordered.length > 1 && (
        <>
          <h3 className={styles.sectionTitle}>{t('web_admin_shell_qa_customise_order')}</h3>
          <OrderedList items={ordered} onChange={setDraft} label={t('web_admin_shell_qa_customise_order')} />
        </>
      )}
      <div className={styles.dialogButtons}>
        <AdminButton kind="outline" onClick={onClose}>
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
    <Dialog open={open} onClose={onClose} variant="basic" elevation={1} label={t('web_admin_shell_qa_customise_title')}>
      {open && <CustomiseForm chosen={chosen} onClose={onClose} onSave={onSave} />}
    </Dialog>
  )
}
