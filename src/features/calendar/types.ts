// Types of the Jellyfin Enhanced plugin's calendar answers (docs/spec/08-calendar-jellyfin-enhanced.md) and of the page's own model.

/** `releaseType` of a calendar event. `Anime` comes from Shoko only. */
export type ReleaseType = 'Episode' | 'CinemaRelease' | 'DigitalRelease' | 'PhysicalRelease' | 'Anime'

/**
 * One event of `GET /JellyfinEnhanced/arr/calendar`. Field names are the plugin's (needed to talk to it). Absent keys
 * are omitted by the server, so everything past the first few fields is optional.
 */
export interface CalendarEvent {
  /** Unique inside one answer (an episode id, or `<movieId>-<releaseType>`). */
  id: string
  /** Which service the event came from. Never shown to the user. */
  source: string
  /** `Series` (an episode) or `Movie`. */
  type: string
  title: string
  subtitle?: string | null
  /** ISO UTC. Episodes: the air instant. Films: a calendar day stamped 00:00 UTC. */
  releaseDate: string
  releaseType: string
  hasFile?: boolean
  monitored?: boolean
  posterUrl?: string | null
  backdropUrl?: string | null
  imdbId?: string | null
  /** Jellyfin id (32 hex) of the series or film, when the server matched it. */
  itemId?: string | null
  /** Jellyfin id of the exact episode, when the server matched it. */
  itemEpisodeId?: string | null
  overview?: string | null
  tvdbId?: number | null
  tmdbId?: number | null
  seasonNumber?: number | null
  episodeNumber?: number | null
  episodeTvdbId?: number | null
  episodeImdbId?: string | null
  episodeTitle?: string | null
  /** `season`, `series` or `midseason` (seen live) when the episode ends one. */
  finaleType?: string | null
  seriesId?: number | null
  instanceName?: string | null
  alsoInInstances?: string[] | null
}

/** One instance that failed; the other instances' events still arrive. */
export interface CalendarSourceError {
  instanceName?: string | null
  source?: string | null
  reason?: string | null
}

export interface CalendarResponse {
  events: CalendarEvent[]
  errors: CalendarSourceError[]
}

/** The part of `GET /JellyfinEnhanced/public-config` the calendar reads. The answer has ~300 more keys. */
export interface EnhancedPublicConfig {
  CalendarPageEnabled?: boolean
  /** English day name, e.g. `Monday`. */
  CalendarFirstDayOfWeek?: string | null
  /** `5pm/5:30pm` = 12-hour; anything else = 24-hour. Read but not applied (see calendarFormat.ts). */
  CalendarTimeFormat?: string | null
  CalendarShowOnlyRequested?: boolean
  CalendarForceOnlyRequested?: boolean
  JellyseerrEnabled?: boolean
  ShokoConfigured?: boolean
}

/** The four views of the page. */
export const CALENDAR_VIEWS = ['agenda', 'day', 'week', 'month'] as const
export type CalendarView = (typeof CALENDAR_VIEWS)[number]

/** Filter chips that test an event's own fields (AND / OR / NOT apply across them). */
/** `anime` is offered only when the plugin has Shoko set up. */
export const CALENDAR_FILTERS = ['episode', 'cinema', 'digital', 'physical', 'anime', 'available', 'requested'] as const
export type CalendarFilter = (typeof CALENDAR_FILTERS)[number]

export type FilterMode = 'any' | 'all'

export interface FilterState {
  /** Chips that are on. None on = everything shows. */
  chips: readonly CalendarFilter[]
  mode: FilterMode
  /** Inverts the chip result. */
  not: boolean
  showUnmonitored: boolean
}

/** What kind of release an entry is, from `releaseType`. */
export type EntryKind = 'episode' | 'cinema' | 'digital' | 'physical' | 'anime' | 'other'

/** One line of the calendar: a single event, or several episodes of one season on one day (collapsed). */
export interface CalendarEntry {
  /** Stable key: the event id, or `group:<series>:<season>:<day>`. */
  key: string
  kind: EntryKind
  /** The first event (by air time, then episode number). */
  event: CalendarEvent
  /** Every event behind the entry; more than one only for a collapsed group. */
  events: readonly CalendarEvent[]
  /** Local calendar day, `YYYY-MM-DD`. */
  day: string
  /** Sort instant (ms). For an all-day entry: local midnight of its day. */
  at: number
  /** Film releases and anime: a day without a time of day ("All day"). */
  allDay: boolean
  /** A timed entry at exactly 00:00 local shows no time (the plugin's rule). */
  showTime: boolean
  /** Every event behind it has its file. */
  available: boolean
  /** For episodes: season and the first and last episode numbers (equal for a single episode). */
  season: number | null
  episodeFrom: number | null
  episodeTo: number | null
  /** The finale type of the last episode in the entry, or null. */
  finale: string | null
  collapsed: boolean
}

/** The entries of one local day. */
export interface CalendarDay {
  day: string
  entries: CalendarEntry[]
}
