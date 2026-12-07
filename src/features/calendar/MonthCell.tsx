// One day of the desktop month: the day number (a link to Day view, today in the primary square with "Today"), its lines and "N more".
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import cal from './calendar.module.css'
import { dayKey, fromDayKey } from './calendarDates'
import { splitOverflow } from './calendarEntries'
import { formatDayNumber } from './calendarFormat'
import { useCalendarUi } from './calendarUiContext'
import { EntryLine } from './EntryLine'
import styles from './MonthGrid.module.css'
import type { CalendarDay } from './types'

export type MonthCellProps = {
  day: CalendarDay
  outside: boolean
  limit: number
  open: ReadonlySet<string>
  onToggle: (key: string) => void
}

export function MonthCell({ day, outside, limit, open, onToggle }: MonthCellProps) {
  const ui = useCalendarUi()
  const { t } = useTranslation()
  const isToday = day.day === dayKey(ui.today)
  const { shown, more } = splitOverflow(day.entries, limit)
  return (
    <div role="gridcell" className={clsx(styles.cell, outside && styles.outside)} data-calendar-day={day.day} data-today={isToday || undefined}>
      <div className={styles.dayRow}>
        <button
          type="button"
          data-focusable
          className={clsx(cal.interactive, styles.dayNumber, isToday && styles.todayNumber)}
          aria-label={new Intl.DateTimeFormat(ui.locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(fromDayKey(day.day))}
          onClick={() => ui.openDayView(day.day)}
        >
          {formatDayNumber(day.day, ui.locale)}
        </button>
        {isToday && <span className={styles.todayLabel}>{t('web_calendar_today_label')}</span>}
      </div>
      <div className={styles.lines}>
        {shown.map((e) => (
          <EntryLine key={e.key} entry={e} expanded={open.has(e.key)} onToggle={() => onToggle(e.key)} />
        ))}
        {more > 0 && (
          <button
            type="button"
            data-focusable
            data-calendar-more={day.day}
            className={clsx(cal.interactive, styles.more)}
            onClick={(ev) => ui.openDayList(day, ev.currentTarget)}
          >
            {t('web_calendar_more', { count: more })}
          </button>
        )}
      </div>
    </div>
  )
}
