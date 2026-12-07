// One line of a month cell or the day list: the type mark, the title cut with an ellipsis, and one end mark; a collapsed group opens its episodes underneath.
import cal from './calendar.module.css'
import { endMark, groupChildren } from './calendarEntries'
import { useCalendarUi } from './calendarUiContext'
import { EntryEndMark } from './EntryEndMark'
import styles from './EntryLine.module.css'
import { GroupChild } from './GroupChild'
import { TypeMark } from './TypeMark'
import type { CalendarEntry } from './types'
import { useEntryProps } from './useEntryProps'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

export type EntryLineProps = {
  entry: CalendarEntry
  expanded?: boolean
  onToggle?: () => void
}

export function EntryLine({ entry, expanded, onToggle }: EntryLineProps) {
  const ui = useCalendarUi()
  const { t } = useTranslation()
  const props = useEntryProps(entry, entry.collapsed ? onToggle : undefined)
  const unmonitored = entry.event.monitored === false
  return (
    <>
      <div
        {...props}
        aria-expanded={entry.collapsed ? !!expanded : undefined}
        aria-label={entry.collapsed ? `${entry.event.title}, ${t('web_calendar_group_episodes', { count: entry.events.length })}` : undefined}
        className={clsx(cal.interactive, styles.line, unmonitored && styles.unmonitored)}
      >
        <TypeMark kind={entry.kind} hollow={unmonitored} />
        <span dir="auto" className={clsx(cal.title, styles.title)}>
          {entry.event.title}
        </span>
        <EntryEndMark mark={endMark(entry, ui.now, ui.requested)} count={entry.events.length} expanded={expanded} />
      </div>
      {entry.collapsed && expanded && groupChildren(entry).map((c) => <GroupChild key={c.key} entry={c} />)}
    </>
  )
}
