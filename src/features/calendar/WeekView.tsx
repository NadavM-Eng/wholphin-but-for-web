// The Week view: seven columns with the weekday and day number on top and each release as two or three lines (title, time and code, episode name).
import cal from './calendar.module.css'
import { dayKey } from './calendarDates'
import { formatDayNumber, formatWeekdayShort } from './calendarFormat'
import { useCalendarUi } from './calendarUiContext'
import type { CalendarDay } from './types'
import { WeekItem } from './WeekItem'
import styles from './WeekView.module.css'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

export type WeekViewProps = {
  days: readonly CalendarDay[]
  /** Below 1100 wide the episode name line is dropped. */
  compact: boolean
}

export function WeekView({ days, compact }: WeekViewProps) {
  const ui = useCalendarUi()
  const { t } = useTranslation()
  const today = dayKey(ui.today)
  return (
    <div className={styles.week} data-calendar-days="week">
      {days.map((d) => {
        const isToday = d.day === today
        return (
          <section key={d.day} className={styles.column} data-calendar-day={d.day} data-today={isToday || undefined}>
            <div className={styles.head}>
              <span className={styles.weekday}>{formatWeekdayShort(d.day, ui.locale)}</span>
              <button
                type="button"
                data-focusable
                className={clsx(cal.interactive, styles.number, isToday && styles.today)}
                onClick={() => ui.openDayView(d.day)}
              >
                {formatDayNumber(d.day, ui.locale)}
              </button>
              {isToday && <span className={styles.todayLabel}>{t('web_calendar_today_label')}</span>}
            </div>
            <div className={styles.items}>
              {d.entries.map((e) => (
                <WeekItem key={e.key} entry={e} compact={compact} />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
