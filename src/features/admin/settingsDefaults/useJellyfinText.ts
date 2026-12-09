// Names and values of the Jellyfin per-person settings a preset may set, in words.
import { useTranslation } from 'react-i18next'
import type { JellyfinField } from '../../../api/settingsCatalog/types'
import { useLanguageName } from './useLanguageName'

export const JELLYFIN_LABEL_KEYS: Record<JellyfinField, string> = {
  AudioLanguagePreference: 'web_admin_settings_jf_audio',
  SubtitleLanguagePreference: 'web_admin_settings_jf_subtitles',
  SubtitleMode: 'web_admin_settings_jf_subtitle_mode',
  PlayDefaultAudioTrack: 'web_admin_settings_jf_default_audio',
  RememberAudioSelections: 'web_admin_settings_jf_remember_audio',
  RememberSubtitleSelections: 'web_admin_settings_jf_remember_subtitles',
  EnableNextEpisodeAutoPlay: 'web_admin_settings_jf_next_episode',
}

export const SUBTITLE_MODE_KEYS: Record<string, string> = {
  Default: 'web_admin_settings_jf_mode_default',
  Always: 'web_admin_settings_jf_mode_always',
  OnlyForced: 'web_admin_settings_jf_mode_forced',
  None: 'web_admin_settings_jf_mode_none',
  Smart: 'web_admin_settings_jf_mode_smart',
}

export function useJellyfinText() {
  const { t } = useTranslation()
  const language = useLanguageName()
  return {
    label: (f: JellyfinField) => t(JELLYFIN_LABEL_KEYS[f]),
    value: (f: JellyfinField, v: unknown): string => {
      // no audio language plays the file's default track, the original sound (the Jellyfin panel says the same)
      if (f === 'AudioLanguagePreference') return v ? language(String(v)) : t('web_admin_settings_jf_original_sound')
      if (f === 'SubtitleLanguagePreference') return v ? language(String(v)) : t('web_admin_settings_jf_no_language')
      if (f === 'SubtitleMode') return t(SUBTITLE_MODE_KEYS[String(v)] ?? 'web_admin_settings_jf_mode_default')
      return t(v ? 'enabled' : 'disabled')
    },
  }
}
