// What a preset sets, one line each, in words: its app settings and its Jellyfin settings.
import { useTranslation } from 'react-i18next'
import type { JellyfinField, Preset } from '../../../api/settingsCatalog/types'
import { JELLYFIN_FIELDS } from '../../../api/settingsCatalog/types'
import { portableGroups } from './settingsModel'
import { HEBREW_VIEWERS } from '../../../api/settingsCatalog/presets'
import styles from './SettingsDefaults.module.css'
import { useJellyfinText } from './useJellyfinText'
import { useValueText } from './useValueText'

/** The app's own "use your profile setting" overrides at that value only repeat the Jellyfin lines: left out. */
const PROFILE_OVERRIDES: ReadonlySet<string> = new Set(['preferredAudioLang', 'preferredSubtitleLang', 'subtitleMode'])

export function PresetParts({ preset }: { preset: Pick<Preset, 'id' | 'name' | 'prefs' | 'jellyfin'> }) {
  const { t } = useTranslation()
  const text = useValueText()
  const jf = useJellyfinText()
  const all = portableGroups().flatMap((g) => g.settings)
  // the built-in preset, unchanged: the three plain lines of the board
  if (isBuiltinHebrew(preset)) {
    return (
      <ul className={styles.presetParts}>
        <li>{t('web_admin_settings_hebrew_part_ui')}</li>
        <li>{t('web_admin_settings_hebrew_part_subs')}</li>
        <li>{t('web_admin_settings_hebrew_part_audio')}</li>
      </ul>
    )
  }
  return (
    <ul className={styles.presetParts}>
      {Object.entries(preset.prefs).map(([k, v]) => {
        if (PROFILE_OVERRIDES.has(k) && (v === '' || v === 'USE_USER_PROFILE')) return null
        const d = all.find((s) => s.key === k)
        return d ? <li key={k}>{t('web_admin_settings_part', { p1: t(d.titleKey), p2: text(d, v) })}</li> : null
      })}
      {JELLYFIN_FIELDS.filter((f) => f in preset.jellyfin).map((f: JellyfinField) => (
        <li key={f}>{t('web_admin_settings_part_jellyfin', { p1: jf.label(f), p2: jf.value(f, preset.jellyfin[f]) })}</li>
      ))}
    </ul>
  )
}

/** The catalog's built-in "Hebrew viewers" preset as shipped. */
function isBuiltinHebrew(p: Pick<Preset, 'id' | 'name' | 'prefs' | 'jellyfin'>): boolean {
  return p.id === HEBREW_VIEWERS.id && p.name === HEBREW_VIEWERS.name && JSON.stringify(p.prefs) === JSON.stringify(HEBREW_VIEWERS.prefs) && JSON.stringify(p.jellyfin) === JSON.stringify(HEBREW_VIEWERS.jellyfin)
}
