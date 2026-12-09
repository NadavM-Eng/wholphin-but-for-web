// The calendar's filter chips: which text names each release filter.
import type { CalendarFilter } from './types'

export const CHIP_KEYS: Record<CalendarFilter, string> = {
  episode: 'web_calendar_type_episode',
  cinema: 'web_calendar_type_cinema',
  digital: 'web_calendar_type_digital',
  physical: 'web_calendar_type_physical',
  anime: 'web_calendar_type_anime',
  available: 'web_calendar_in_library',
  requested: 'web_calendar_my_requests',
}
