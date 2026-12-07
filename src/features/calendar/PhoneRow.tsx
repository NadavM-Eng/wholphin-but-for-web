// A phone row (Month's day list, Agenda): the time, the type mark, the title over the episode line, and the green play mark when the file is there.
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import { CalIcon } from './CalIcon'
import cal from './calendar.module.css'
import { formatTime } from './calendarFormat'
import { useCalendarUi } from './calendarUiContext'
import { EpisodeLine } from './EpisodeLine'
import styles from './PhoneRow.module.css'
import { TypeMark } from './TypeMark'
import type { CalendarEntry } from './types'
import { useEntryProps } from './useEntryProps'

export function PhoneRow({ entry }: { entry: CalendarEntry }) {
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
        <EpisodeLine entry={entry} className={clsx(cal.title, styles.line)} />
      </span>
      {entry.available && !entry.collapsed && (
        <span className={styles.play}>
          <CalIcon name="play" size={16} />
        </span>
      )}
    </div>
  )
}
