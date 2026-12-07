// The filter panel's sentences in words ("Shows releases that are an Episode or a Digital release.", "No release this month is both …"), built with Intl.ListFormat in the page language.
import type { TFunction } from 'i18next'
import type { CalendarFilter, FilterState } from './types'

export const CHIP_KEYS: Record<CalendarFilter, string> = {
  episode: 'web_calendar_type_episode',
  cinema: 'web_calendar_type_cinema',
  digital: 'web_calendar_type_digital',
  physical: 'web_calendar_type_physical',
  anime: 'web_calendar_type_anime',
  available: 'web_calendar_in_library',
  requested: 'web_calendar_my_requests',
}

function list(t: TFunction, f: FilterState, locale: string, type: 'conjunction' | 'disjunction'): { names: string[]; joined: string } {
  const names = f.chips.map((c) => t(CHIP_KEYS[c]))
  return { names, joined: new Intl.ListFormat(locale, { type, style: 'long' }).format(names) }
}

/** What the current filters show, in one sentence. */
export function filterSentence(t: TFunction, f: FilterState, locale: string): string {
  if (f.chips.length === 0) return t('web_calendar_sentence_every')
  const { names, joined } = list(t, f, locale, f.mode === 'all' ? 'conjunction' : 'disjunction')
  if (f.not) return t('web_calendar_sentence_not', { list: joined })
  if (f.mode === 'any' && names.length === 2) return t('web_calendar_match_sentence', { a: names[0], b: names[1] })
  return t(f.mode === 'all' ? 'web_calendar_sentence_all' : 'web_calendar_sentence_any', { list: joined })
}

/** Why nothing is left: which combination matched nothing in the period. */
export function noMatchSentence(t: TFunction, f: FilterState, locale: string, monthView: boolean): string {
  if (f.chips.length === 0 || f.not) return t('web_calendar_nomatch_hidden')
  const { names, joined } = list(t, f, locale, f.mode === 'all' ? 'conjunction' : 'disjunction')
  if (monthView && f.mode === 'all' && names.length === 2) return t('web_calendar_nomatch_body', { a: names[0], b: names[1] })
  return t('web_calendar_nomatch_list', { list: joined })
}
