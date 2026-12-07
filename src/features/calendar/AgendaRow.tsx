// One Agenda row: the time, the mark, the title followed by the episode code and name or the release type, and Play.
import clsx from 'clsx'
import cal from './calendar.module.css'
import { formatTime } from './calendarFormat'
import { useCalendarUi } from './calendarUiContext'
import styles from './AgendaView.module.css'
import { EpisodeLine } from './EpisodeLine'
import { RowPlay } from './RowPlay'
import { TypeMark } from './TypeMark'
import type { CalendarEntry } from './types'
import { useEntryProps } from './useEntryProps'
import { useTranslation } from 'react-i18next'

export function AgendaRow({ entry }: { entry: CalendarEntry }) {
  const ui = useCalendarUi()
  const { t } = useTranslation()
  const props = useEntryProps(entry)
  const unmonitored = entry.event.monitored === false
  return (
    <div {...props} className={clsx(cal.interactive, styles.row, unmonitored && styles.unmonitored)}>
      <span className={clsx(cal.secondary, styles.time)}>
        {entry.allDay ? t('web_calendar_all_day') : entry.showTime ? <bdi dir="ltr">{formatTime(entry.at, ui.locale)}</bdi> : null}
      </span>
      <TypeMark kind={entry.kind} hollow={unmonitored} />
      <span className={styles.main}>
        <span dir="auto" className={clsx(cal.title, styles.title)}>
          {entry.event.title}
        </span>
        <EpisodeLine entry={entry} className={styles.line} />
      </span>
      <RowPlay entry={entry} />
    </div>
  )
}
