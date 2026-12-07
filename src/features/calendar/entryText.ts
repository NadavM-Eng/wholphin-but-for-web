// Words for an entry that several parts share: the type name, the episode line ("S01E01 · Departure"), the finale label.
import type { TFunction } from 'i18next'
import { episodeCode } from './calendarFormat'
import type { CalendarEntry, EntryKind } from './types'

const TYPE_KEYS: Record<EntryKind, string> = {
  episode: 'web_calendar_type_episode',
  cinema: 'web_calendar_type_cinema',
  digital: 'web_calendar_type_digital',
  physical: 'web_calendar_type_physical',
  anime: 'web_calendar_type_anime',
  other: 'web_calendar_type_episode',
}

export const typeLabel = (t: TFunction, kind: EntryKind): string => t(TYPE_KEYS[kind])

/** The code ("S01E01", "S01E01–E04") of an episode entry, or null. */
export const entryCode = (e: CalendarEntry): string | null => episodeCode(e.season, e.episodeFrom, e.episodeTo)

/** The episode's own name, "N episodes" for a group, "TBA" when not announced; null for films. */
export function entryName(t: TFunction, e: CalendarEntry): string | null {
  if (e.kind !== 'episode' && e.kind !== 'anime') return null
  if (e.collapsed) return t('web_calendar_episodes', { count: e.events.length })
  return e.event.episodeTitle?.trim() || t('web_calendar_tba')
}

/** The release year of a film from its subtitle (the plugin sends the year there) or its date. */
export function filmYear(e: CalendarEntry): string {
  const m = /\b(\d{4})\b/.exec(e.event.subtitle ?? '')
  return m ? m[1] : e.day.slice(0, 4)
}

export function finaleLabel(t: TFunction, finale: string | null): string | null {
  if (!finale) return null
  if (finale === 'season') return t('web_calendar_finale_season')
  if (finale === 'series') return t('web_calendar_finale_series')
  if (finale === 'midseason') return t('web_calendar_finale_midseason')
  return t('web_calendar_finale')
}
