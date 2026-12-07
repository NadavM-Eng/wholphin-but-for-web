// The Agenda view: day blocks with the weekday over the day number (today in the primary square), then one row per release with its time, title, episode code and name or type, and Play.
import { AgendaRow } from './AgendaRow'
import styles from './AgendaView.module.css'
import { dayKey } from './calendarDates'
import { formatDayNumber, formatWeekdayShort } from './calendarFormat'
import { useCalendarUi } from './calendarUiContext'
import type { CalendarDay } from './types'
import clsx from 'clsx'

export function AgendaView({ days }: { days: readonly CalendarDay[] }) {
  const ui = useCalendarUi()
  const today = dayKey(ui.today)
  return (
    <div className={styles.agenda} data-calendar-days="agenda">
      {days.map((d) => (
        <section key={d.day} className={styles.block} data-calendar-day={d.day} data-today={d.day === today || undefined}>
          <button type="button" tabIndex={-1} className={styles.date} onClick={() => ui.openDayView(d.day)}>
            <span className={styles.weekday}>{formatWeekdayShort(d.day, ui.locale)}</span>
            <span className={clsx(styles.number, d.day === today && styles.today)}>{formatDayNumber(d.day, ui.locale)}</span>
          </button>
          <div className={styles.rows}>
            {d.entries.map((e) => (
              <AgendaRow key={e.key} entry={e} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
