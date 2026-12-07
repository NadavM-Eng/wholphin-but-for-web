// The view menu: Day, Week, Month and Agenda with their keys (D, W, M, A) and a check on the current one; List is the only layout.
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import { CalIcon } from './CalIcon'
import cal from './calendar.module.css'
import { VIEW_KEYS } from './calendarShortcuts'
import type { CalendarView } from './types'
import styles from './ViewMenu.module.css'

const ORDER: CalendarView[] = ['day', 'week', 'month', 'agenda']

export type ViewMenuProps = {
  views: readonly CalendarView[]
  current: CalendarView
  onPick: (v: CalendarView) => void
}

export function ViewMenu({ views, current, onPick }: ViewMenuProps) {
  const { t } = useTranslation()
  return (
    <div className={styles.menu}>
      {ORDER.filter((v) => views.includes(v)).map((v) => (
        <button
          key={v}
          type="button"
          role="menuitemradio"
          aria-checked={v === current}
          data-focusable
          data-initial-focus={v === current || undefined}
          data-calendar-view={v}
          className={clsx(cal.interactive, styles.item)}
          onClick={() => onPick(v)}
        >
          <span className={styles.check}>{v === current && <CalIcon name="check" size={16} />}</span>
          <span className={styles.label}>{t(`web_calendar_view_${v}`)}</span>
          <kbd className={clsx(cal.secondary, styles.key)}>{VIEW_KEYS[v]}</kbd>
        </button>
      ))}
    </div>
  )
}
