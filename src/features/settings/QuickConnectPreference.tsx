import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getSession } from '../../api/session'
import { toast } from '../../app/toast'
import { Dialog } from '../../ui'
import { ClickPreference } from './ClickPreference'
import { QuickConnectApprove } from './QuickConnectApprove'
import styles from './QuickConnectPreference.module.css'

/**
 * Quick Connect, authorize another device (PreferencesContent.kt:542-556,734-763; QuickConnectDialog.kt): a 360dp
 * dialog with the code box. Web: the same form as the drawer's Quick Connect page (QuickConnectApprove), with its plain
 * explanation; success toasts and closes, as upstream.
 */
export function QuickConnectPreference({ id, title, summary }: { id: string; title: string; summary?: string | null }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <>
      <ClickPreference
        id={id}
        title={title}
        summary={summary ?? undefined}
        onClick={() => {
          if (!getSession()) return
          setOpen(true)
        }}
      />
      <Dialog open={open} onClose={() => setOpen(false)} variant="basic" elevation={3} label={t('quick_connect_code')}>
        <div className={styles.column}>
          <p className={styles.title}>{t('quick_connect')}</p>
          {open && (
            <QuickConnectApprove
              onApproved={() => {
                toast(t('quick_connect_success'))
                setOpen(false)
              }}
            />
          )}
        </div>
      </Dialog>
    </>
  )
}
