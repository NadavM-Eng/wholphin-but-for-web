// The "Default settings" link for a panel head on the Users page (beside "Sign-up settings").
import { useTranslation } from 'react-i18next'
import { nav } from '../../../app/nav'
import { PanelLink } from '../ui/PanelLink'

export function DefaultSettingsLink() {
  const { t } = useTranslation()
  return <PanelLink to={nav.admin.settingsDefaults()}>{t('web_admin_settings_title')}</PanelLink>
}
