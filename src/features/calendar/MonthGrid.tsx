// The desktop month: weekday names, seven equal columns of day cells with up to four lines (three below 1100 wide) and "N more", days of the neighbouring months faded.
import { fromDayKey, type Weekday } from './calendarDates'
import { weekdayNames } from './calendarFormat'
import { useCalendarUi } from './calendarUiContext'
import { MonthCell } from './MonthCell'
import styles from './MonthGrid.module.css'
import type { CalendarDay } from './types'
import { useState } from 'react'

export type MonthGridProps = {
  days: readonly CalendarDay[]
  /** The month shown (0-11); other days are faded. */
  month: number
  weekStart: Weekday
  /** Lines per cell before "N more". */
  limit: number
}

export function MonthGrid({ days, month, weekStart, limit }: MonthGridProps) {
  const ui = useCalendarUi()
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const toggle = (key: string) =>
    setOpen((s) => {
      const n = new Set(s)
      if (n.has(key)) n.delete(key)
      else n.add(key)
      return n
    })
  const weeks: CalendarDay[][] = []
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7) as CalendarDay[])
  return (
    <div className={styles.month} data-calendar-days="month">
      <div className={styles.weekdays} aria-hidden>
        {weekdayNames(weekStart, ui.locale, ui.locale.startsWith('he') ? 'long' : 'short').map((n) => (
          <span key={n} className={styles.weekday}>
            {n}
          </span>
        ))}
      </div>
      <div className={styles.grid} role="grid">
        {weeks.map((w) => (
          <div key={w[0].day} className={styles.week} role="row">
            {w.map((d) => (
              <MonthCell key={d.day} day={d} outside={fromDayKey(d.day).getMonth() !== month} limit={limit} open={open} onToggle={toggle} />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

