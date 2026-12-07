// The "N more" day list: the day marker and full date with a close button, every entry line of the day, and "Open in Day view".
import clsx from 'clsx'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalButton } from './CalButton'
import { CalIcon } from './CalIcon'
import { dayKey } from './calendarDates'
import { formatDayHeading, formatDayNumber } from './calendarFormat'
import { useCalendarUi } from './calendarUiContext'
import styles from './DayListPopup.module.css'
import { EntryLine } from './EntryLine'
import type { CalendarDay } from './types'

export type DayListPopupProps = {
  day: CalendarDay
  onClose: () => void
}

export function DayListPopup({ day, onClose }: DayListPopupProps) {
  const ui = useCalendarUi()
  const { t } = useTranslation()
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const isToday = day.day === dayKey(ui.today)
  return (
    <div className={styles.list} data-calendar-day-list={day.day}>
      <div className={styles.head}>
        <span className={clsx(styles.marker, isToday && styles.today)}>{formatDayNumber(day.day, ui.locale)}</span>
        <span className={styles.date}>{formatDayHeading(day.day, ui.locale, ui.today)}</span>
        <CalButton variant="bare" size={32} label={t('web_calendar_close')} onClick={onClose} icon={<CalIcon name="close" size={18} />} />
      </div>
      <div className={styles.lines}>
        {day.entries.map((e) => (
          <EntryLine
            key={e.key}
            entry={e}
            expanded={open.has(e.key)}
            onToggle={() =>
              setOpen((s) => {
                const n = new Set(s)
                if (n.has(e.key)) n.delete(e.key)
                else n.add(e.key)
                return n
              })
            }
          />
        ))}
      </div>
      <CalButton
        variant="link"
        className={styles.open}
        onClick={() => {
          onClose()
          ui.openDayView(day.day)
        }}
      >
        {t('web_calendar_open_day')}
      </CalButton>
    </div>
  )
}
