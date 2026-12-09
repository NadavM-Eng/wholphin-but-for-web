// The "Help" link to the picture guides in the top row of the sign-in pages on wider screens (phones have "Need help?" under the page: HelpFooterLink).
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { nav } from '../../app/nav'
import { HelpIcon } from './HelpIcon'
import styles from './HelpLink.module.css'
import { useHelpTexts } from './helpTexts'

export function HelpLink() {
  const { t } = useTranslation()
  const ready = useHelpTexts()
  if (!ready) return null
  return (
    <Link className={styles.link} to={nav.help(true)} aria-label={t('web_help_link')} data-focusable data-help-link>
      <HelpIcon name="help" size={22} strokeWidth={1.9} />
      <span className={styles.word}>{t('web_help_link')}</span>
    </Link>
  )
}
