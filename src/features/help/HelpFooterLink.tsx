// "Need help?" under the sign-in, sign-up and reset pages on phones (the top row has no room there for the Help link); hidden on wider screens and on the Help pages themselves.
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { nav } from '../../app/nav'
import { HelpIcon } from './HelpIcon'
import styles from './HelpFooterLink.module.css'
import { useHelpTexts } from './helpTexts'

export function HelpFooterLink() {
  const { t } = useTranslation()
  const ready = useHelpTexts()
  const onHelp = useLocation().pathname.startsWith('/help')
  if (!ready || onHelp) return null
  return (
    <p className={styles.row}>
      <Link className={styles.link} to={nav.help(true)} data-focusable data-help-footer-link>
        <HelpIcon name="help" size={20} strokeWidth={1.9} />
        {t('web_help_need_help')}
      </Link>
    </p>
  )
}
