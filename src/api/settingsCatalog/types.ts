// Shapes of the settings layers (default settings, presets, set by the administrator, the person's own choices), shared by the app, the admin panel and our server.

/** The display-preferences client our documents live under; not the TV app's "Wholphin", so neither app overwrites the other. */
export const SETTINGS_CLIENT = 'Wholphin Web'
/** The person's own choices; written only by that person's devices. */
export const MINE_DOC_ID = 'wholphin-web-mine'
/** Values the administrator set for this person; written only by the admin panel. */
export const MANAGED_DOC_ID = 'wholphin-web-managed'
/** The one `CustomPrefs` key of both documents (not one of Jellyfin's reserved names). */
export const DOC_PREF_KEY = 'wholphin-web'

/** Our server's settings routes (same origin). */
export const SETTINGS_MOUNT = '/wh-api/settings'

/** A person's own choice: the value and when it was chosen (ms since 1970), so devices merge key by key. */
export interface ChosenValue {
  v: unknown
  at: number
}

/** A value the administrator set for one person: `admin` (by hand) or `preset:<id>`. */
export interface ManagedValue extends ChosenValue {
  by: string
}

/** A server default: `everyone` = also over choices people made before `at`; otherwise only for people who never chose. */
export interface DefaultValue {
  v: unknown
  at: number
  everyone: boolean
  /** the administrator who set it (catalog only; the answer to viewers leaves it out) */
  by?: string
}

export interface MineDoc {
  v: 1
  values: Record<string, ChosenValue>
}

export interface ManagedDoc {
  v: 1
  values: Record<string, ManagedValue>
  /** presets applied to this person, oldest first */
  presets: string[]
}

/** The Jellyfin per-person fields a preset may set (UserConfiguration). */
export const JELLYFIN_FIELDS = [
  'AudioLanguagePreference',
  'SubtitleLanguagePreference',
  'SubtitleMode',
  'PlayDefaultAudioTrack',
  'RememberAudioSelections',
  'RememberSubtitleSelections',
  'EnableNextEpisodeAutoPlay',
] as const
export type JellyfinField = (typeof JELLYFIN_FIELDS)[number]

export const JELLYFIN_SUBTITLE_MODES = ['Default', 'Always', 'OnlyForced', 'None', 'Smart'] as const
export type JellyfinSubtitleMode = (typeof JELLYFIN_SUBTITLE_MODES)[number]

export interface JellyfinFields {
  AudioLanguagePreference?: string
  SubtitleLanguagePreference?: string
  SubtitleMode?: JellyfinSubtitleMode
  PlayDefaultAudioTrack?: boolean
  RememberAudioSelections?: boolean
  RememberSubtitleSelections?: boolean
  EnableNextEpisodeAutoPlay?: boolean
}

export interface Preset {
  /** lower-case letters, digits and dashes */
  id: string
  name: string
  /** app preferences (portable keys only) */
  prefs: Record<string, unknown>
  /** Jellyfin's own per-person settings, so the person's other apps follow too */
  jellyfin: JellyfinFields
  updatedAt: number
  /** the administrator who saved it last */
  updatedBy?: string
}

/** The whole catalog, as our server keeps it (DATA_DIR/settings.json) and shows it to the administrator. */
export interface Catalog {
  defaults: Record<string, DefaultValue>
  presets: Preset[]
  updatedAt: number
}

/** What any signed-in person reads: the defaults only (no presets, nothing about anyone). */
export interface DefaultsAnswer {
  defaults: Record<string, DefaultValue>
  updatedAt: number
}

/** Where a value a person sees comes from. */
export type PrefSource = 'builtin' | 'default' | 'admin' | 'mine' | 'device'
