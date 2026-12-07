// The phone month: a compact grid (number over up to three type marks, a hollow fourth for "more") and the chosen day's releases under it.
import clsx from 'clsx'
import cal from './calendar.module.css'
import { dayKey, fromDayKey, type Weekday } from './calendarDates'
import { formatDayNumber, weekdayNames } from './calendarFormat'
import { useCalendarUi } from './calendarUiContext'
import { PhoneDayHeading } from './PhoneDayHeading'
import styles from './PhoneMonth.module.css'
import { PhoneRow } from './PhoneRow'
import { TypeMark } from './TypeMark'
import type { CalendarDay } from './types'

export type PhoneMonthProps = {
  days: readonly CalendarDay[]
  month: number
  weekStart: Weekday
  /** The chosen day (the page's anchor). */
  selected: string
  onSelect: (day: string) => void
}

export function PhoneMonth({ days, month, weekStart, selected, onSelect }: PhoneMonthProps) {
  const ui = useCalendarUi()
  const today = dayKey(ui.today)
  const chosen = days.find((d) => d.day === selected)
  return (
    <div className={styles.root} data-calendar-days="month">
      <div className={styles.grid}>
        {weekdayNames(weekStart, ui.locale, 'narrow').map((n, i) => (
          <span key={i} className={styles.weekday} aria-hidden>
            {n}
          </span>
        ))}
        {days.map((d) => {
          const outside = fromDayKey(d.day).getMonth() !== month
          const marks = d.entries.slice(0, 3)
          return (
            <button
              key={d.day}
              type="button"
              data-focusable
              data-calendar-day={d.day}
              aria-pressed={d.day === selected}
              aria-label={new Intl.DateTimeFormat(ui.locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(fromDayKey(d.day))}
              className={clsx(cal.interactive, styles.cell, outside && styles.outside, d.day === selected && styles.selected)}
              onClick={() => onSelect(d.day)}
            >
              <span className={clsx(styles.number, d.day === today && styles.today)}>{formatDayNumber(d.day, ui.locale)}</span>
              <span className={styles.marks}>
                {marks.map((e) => (
                  <TypeMark key={e.key} kind={e.kind} size={6} hollow={e.event.monitored === false} />
                ))}
                {d.entries.length > 3 && <TypeMark kind="other" size={6} hollow />}
              </span>
            </button>
          )
        })}
      </div>
      <PhoneDayHeading day={selected} />
      <div className={styles.rows}>{chosen?.entries.map((e) => <PhoneRow key={e.key} entry={e} />)}</div>
    </div>
  )
}
