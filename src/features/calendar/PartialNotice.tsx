// The notice above the calendar when one source failed: "Some releases couldn't be loaded." with Try again and a dismiss cross; it never names the source.
import { useTranslation } from 'react-i18next'
import { CalButton } from './CalButton'
import { CalIcon } from './CalIcon'
import styles from './PartialNotice.module.css'

export function PartialNotice({ onRetry, onDismiss }: { onRetry: () => void; onDismiss: () => void }) {
  const { t } = useTranslation()
  return (
    <div className={styles.notice} role="status" data-calendar-state="source-failed">
      <span className={styles.icon}>
        <CalIcon name="warning" size={18} />
      </span>
      <span className={styles.text}>{t('web_calendar_partial')}</span>
      <CalButton size={32} onClick={onRetry}>
        {t('web_calendar_try_again')}
      </CalButton>
      <CalButton variant="bare" size={32} label={t('web_calendar_dismiss')} onClick={onDismiss} icon={<CalIcon name="close" size={16} />} />
    </div>
  )
}
