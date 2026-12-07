// The ⓘ help mark beside a setting or figure (K-Popups): a round button that shows its tooltip on hover, keyboard focus or a tap.
import { useTranslation } from 'react-i18next'
import styles from './HelpMark.module.css'
import { LineIcon } from './LineIcon'

export function HelpMark({ text, title, className }: { text: string; title?: string; className?: string }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      className={className ? `${styles.mark} ${className}` : styles.mark}
      aria-label={t('web_admin_help')}
      data-tip={text}
      data-tip-title={title}
      data-tip-tap
      data-admin-help
    >
      <LineIcon name="info" size={16} />
    </button>
  )
}
