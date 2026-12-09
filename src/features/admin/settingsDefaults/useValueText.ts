// A setting's value in words for the admin panel, with Jellyfin's language names and the app's interface language names.
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { localeDisplayName } from '../../settings/uiLocales'
import { useLanguageName } from './useLanguageName'
import { valueText, type SettingDesc } from './settingsModel'

export function useValueText(): (desc: SettingDesc, value: unknown) => string {
  const { t, i18n } = useTranslation()
  const language = useLanguageName()
  return useCallback(
    (desc: SettingDesc, value: unknown) =>
      valueText(desc, value, {
        t,
        languageName: language,
        localeName: (tag) => localeDisplayName(tag, i18n.language) ?? localeDisplayName(tag, 'en'),
      }),
    [t, i18n.language, language],
  )
}
