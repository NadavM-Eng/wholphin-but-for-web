// The notice on the admin settings pages while settings do not follow the person on this server (SETTINGS_SYNC_ENABLED off).
import { useTranslation } from 'react-i18next'
import { LineIcon } from '../ui/LineIcon'
import styles from './SettingsDefaults.module.css'

export function SyncOffNotice() {
  const { t } = useTranslation()
  return (
    <p className={styles.infoLine} data-settings-sync-off>
      <LineIcon name="info" />
      {t('web_admin_settings_sync_off')}
    </p>
  )
}
