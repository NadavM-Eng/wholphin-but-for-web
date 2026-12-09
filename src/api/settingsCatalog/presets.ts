// The built-in preset the owner asked for, "Hebrew viewers": Hebrew interface, Hebrew subtitles always, the original sound first.
import type { Preset } from './types.ts'

/**
 * Owner's answer 5 (docs/spec/settings/default-settings-research.md section 9). The app's three profile overrides go
 * back to "use your profile setting", so the Jellyfin values below decide in this app, the TV app and jellyfin-web
 * alike. "Original sound first": no audio language preference and the file's default track, which is the original
 * in almost every release (Jellyfin has no "original language" setting).
 */
export const HEBREW_VIEWERS: Preset = {
  id: 'hebrew',
  name: 'Hebrew viewers',
  prefs: {
    userInterfaceLanguage: 'he',
    preferredAudioLang: '',
    preferredSubtitleLang: '',
    subtitleMode: 'USE_USER_PROFILE',
  },
  jellyfin: {
    SubtitleLanguagePreference: 'heb',
    SubtitleMode: 'Always',
    AudioLanguagePreference: '',
    PlayDefaultAudioTrack: true,
  },
  updatedAt: 0,
}

/** The presets a new catalog starts with. */
export function seedPresets(): Preset[] {
  return [structuredClone(HEBREW_VIEWERS)]
}
