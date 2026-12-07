// One release in a Week column: the mark and title with its end mark, the time and code (or "All day · Cinema release"), and the episode name.
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import cal from './calendar.module.css'
import { endMark } from './calendarEntries'
import { formatTime } from './calendarFormat'
import { useCalendarUi } from './calendarUiContext'
import { EntryEndMark } from './EntryEndMark'
import { entryCode, entryName, typeLabel } from './entryText'
import { TypeMark } from './TypeMark'
import type { CalendarEntry } from './types'
import { useEntryProps } from './useEntryProps'
import styles from './WeekView.module.css'

export function WeekItem({ entry, compact }: { entry: CalendarEntry; compact: boolean }) {
  const ui = useCalendarUi()
  const { t } = useTranslation()
  const props = useEntryProps(entry)
  const unmonitored = entry.event.monitored === false
  const code = entryCode(entry)
  const name = entryName(t, entry)
  const when = entry.allDay ? t('web_calendar_all_day') : entry.showTime ? formatTime(entry.at, ui.locale) : null
  return (
    <div {...props} className={clsx(cal.interactive, styles.item, unmonitored && styles.unmonitored)}>
      <span className={styles.first}>
        <TypeMark kind={entry.kind} hollow={unmonitored} />
        <span dir="auto" className={clsx(cal.title, styles.title)}>
          {entry.event.title}
        </span>
        <EntryEndMark mark={endMark(entry, ui.now, ui.requested)} count={entry.events.length} />
      </span>
      <span className={clsx(cal.secondary, styles.sub)}>
        {when && <bdi dir={entry.allDay ? undefined : 'ltr'}>{when}</bdi>}
        {when && (code || entry.allDay) && ' · '}
        {code ? <bdi dir="ltr">{code}</bdi> : entry.allDay ? typeLabel(t, entry.kind) : null}
      </span>
      {!compact && name && (
        <span dir="auto" className={clsx(cal.title, cal.secondary, styles.sub)}>
          {name}
        </span>
      )}
    </div>
  )
}
