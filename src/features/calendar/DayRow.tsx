// One row of the Day view: the time, the mark, the title over the episode line or "Film · 2026", the type and Play.
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import cal from './calendar.module.css'
import { formatTime } from './calendarFormat'
import { useCalendarUi } from './calendarUiContext'
import styles from './DayView.module.css'
import { EpisodeLine } from './EpisodeLine'
import { typeLabel } from './entryText'
import { RowPlay } from './RowPlay'
import { TypeMark } from './TypeMark'
import type { CalendarEntry } from './types'
import { useEntryProps } from './useEntryProps'

export function DayRow({ entry }: { entry: CalendarEntry }) {
  const ui = useCalendarUi()
  const { t } = useTranslation()
  const props = useEntryProps(entry)
  const unmonitored = entry.event.monitored === false
  return (
    <div {...props} className={clsx(cal.interactive, styles.row, unmonitored && styles.unmonitored)}>
      <span className={clsx(cal.secondary, styles.time)}>
        {entry.allDay ? t('web_calendar_all_day') : entry.showTime ? <bdi dir="ltr">{formatTime(entry.at, ui.locale)}</bdi> : null}
      </span>
      <TypeMark kind={entry.kind} hollow={unmonitored} className={styles.mark} />
      <span className={styles.main}>
        <span dir="auto" className={clsx(cal.title, styles.title)}>
          {entry.event.title}
        </span>
        <EpisodeLine entry={entry} film="year" className={styles.line} />
      </span>
      <span className={styles.type}>{typeLabel(t, entry.kind)}</span>
      <span className={styles.playCol}>
        <RowPlay entry={entry} />
      </span>
    </div>
  )
}
