// "S01E01 · Departure": the code as a left-to-right isolate and the name in its own direction, in the page's reading order; or the release type for films.
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import cal from './calendar.module.css'
import { entryCode, entryName, filmYear, typeLabel } from './entryText'
import type { CalendarEntry } from './types'

export type EpisodeLineProps = {
  entry: CalendarEntry
  /** Films: "Digital release" (default) or "Film · 2026" (Day view, details). */
  film?: 'type' | 'year'
  className?: string
}

export function EpisodeLine({ entry, film = 'type', className }: EpisodeLineProps) {
  const { t } = useTranslation()
  const code = entryCode(entry)
  const name = entryName(t, entry)
  if (code == null && name == null) {
    const text = film === 'year' ? t('web_calendar_film_year', { year: filmYear(entry) }) : typeLabel(t, entry.kind)
    return <span className={clsx(cal.secondary, className)}>{text}</span>
  }
  return (
    <span className={clsx(cal.secondary, className)} data-episode-line>
      {code && <bdi dir="ltr">{code}</bdi>}
      {code && name && ' · '}
      {name && <bdi dir="auto">{name}</bdi>}
    </span>
  )
}
