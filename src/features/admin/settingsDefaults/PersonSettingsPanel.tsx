// The panel on one person's admin page that opens their settings (what they see in the app, their Jellyfin languages, the presets).
import { useTranslation } from 'react-i18next'
import { nav } from '../../../app/nav'
import { Panel } from '../ui/Panel'
import { SettingRow } from '../ui/SettingRow'

export function PersonSettingsPanel({ userId }: { userId: string }) {
  const { t } = useTranslation()
  return (
    <Panel name="person-settings-link" title={t('web_admin_settings_app_title')}>
      <SettingRow label={t('web_admin_settings_person_link')} help={t('web_admin_settings_person_link_help')} to={nav.admin.userSettings(userId)} />
    </Panel>
  )
}
