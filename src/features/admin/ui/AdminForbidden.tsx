// The inline "no permission" message an admin page shows when the server answers 403, with a way back to Home.
import { useTranslation } from 'react-i18next'
import { nav } from '../../../app/nav'
import styles from './AdminForbidden.module.css'
import { AdminButton } from './AdminButton'

export function AdminForbidden() {
  const { t } = useTranslation()
  return (
    <div className={styles.box} role="alert" data-admin-forbidden>
      <h2 className={styles.title}>{t('web_admin_shell_forbidden_title')}</h2>
      <p className={styles.message}>{t('web_admin_shell_forbidden_message')}</p>
      <div>
        <AdminButton to={nav.home()}>{t('web_admin_shell_go_home')}</AdminButton>
      </div>
    </div>
  )
}
