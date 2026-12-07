// A phone day heading: "Today · Monday, December 7" in the primary colour for today, "Tomorrow · …", else the full date.
import clsx from 'clsx'
import { dayKey } from './calendarDates'
import { formatDayHeading, relativeDayName } from './calendarFormat'
import { useCalendarUi } from './calendarUiContext'
import styles from './PhoneDayList.module.css'

export function PhoneDayHeading({ day }: { day: string }) {
  const ui = useCalendarUi()
  const rel = relativeDayName(day, ui.today, ui.locale)
  // today and tomorrow are named; "yesterday" is not used on the phone boards
  const named = rel && day >= dayKey(ui.today) ? rel : null
  const date = formatDayHeading(day, ui.locale, ui.today)
  return (
    <h2 className={clsx(styles.heading, day === dayKey(ui.today) && styles.today)}>{named ? `${named} · ${date}` : date}</h2>
  )
}
