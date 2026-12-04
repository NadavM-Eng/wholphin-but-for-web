// The quiet one-line states every Overview section shares: "Loading...", "nothing here", and an error with Try again.
import { useTranslation } from 'react-i18next'
import { AdminButton } from '../ui/AdminButton'
import styles from './Overview.module.css'

export function BlockLoading() {
  const { t } = useTranslation()
  return (
    <p className={styles.quiet} role="status" aria-busy="true">
      {t('web_admin_overview_loading')}
    </p>
  )
}

export function BlockEmpty({ text }: { text: string }) {
  return (
    <p className={styles.quiet} data-admin-empty>
      {text}
    </p>
  )
}

export function BlockError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div className={styles.blockError} role="alert">
      <span>{t('web_admin_overview_error')}</span>
      <AdminButton kind="text" onClick={onRetry}>
        {t('web_admin_overview_retry')}
      </AdminButton>
    </div>
  )
}
