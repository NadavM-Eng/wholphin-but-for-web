// "▶ Play" at the end of an Agenda or Day row when the file is there; the keyboard reaches Play through Enter (details) or the menu.
import { useTranslation } from 'react-i18next'
import { CalIcon } from './CalIcon'
import { useCalendarUi } from './calendarUiContext'
import styles from './RowPlay.module.css'
import type { CalendarEntry } from './types'

export function RowPlay({ entry }: { entry: CalendarEntry }) {
  const ui = useCalendarUi()
  const { t } = useTranslation()
  if (!ui.actions.canPlay(entry)) return null
  return (
    <button
      type="button"
      tabIndex={-1}
      data-calendar-play
      className={styles.play}
      onClick={(e) => {
        e.stopPropagation()
        void ui.actions.play(entry)
      }}
    >
      <CalIcon name="play" size={12} />
      {t('web_calendar_play')}
    </button>
  )
}
