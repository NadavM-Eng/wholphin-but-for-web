// One episode of an opened group in a month cell: "S01E01 · The Bell", indented, with its own end mark.
import clsx from 'clsx'
import cal from './calendar.module.css'
import { endMark } from './calendarEntries'
import { useCalendarUi } from './calendarUiContext'
import { EntryEndMark } from './EntryEndMark'
import styles from './EntryLine.module.css'
import { EpisodeLine } from './EpisodeLine'
import type { CalendarEntry } from './types'
import { useEntryProps } from './useEntryProps'

export function GroupChild({ entry }: { entry: CalendarEntry }) {
  const ui = useCalendarUi()
  const props = useEntryProps(entry)
  return (
    <div {...props} className={clsx(cal.interactive, styles.line, styles.child)}>
      <EpisodeLine entry={entry} className={clsx(cal.title, styles.childText)} />
      <EntryEndMark mark={endMark(entry, ui.now, ui.requested)} />
    </div>
  )
}
