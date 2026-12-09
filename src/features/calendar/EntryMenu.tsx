// The right-click menu of an entry (long-press on touch): a caption, Play, Details, Go to show or film, Go to episode, then Request; actions that don't apply stay visible, disabled, with the reason.
import cal from './calendar.module.css'
import { useCalendarUi } from './calendarUiContext'
import { CalIcon } from './CalIcon'
import styles from './EntryMenu.module.css'
import { EntryMenuItem } from './EntryMenuItem'
import { entryCode } from './entryText'
import type { CalendarEntry } from './types'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

export type EntryMenuProps = {
  entry: CalendarEntry
  onClose: () => void
}

export function EntryMenu({ entry, onClose }: EntryMenuProps) {
  const ui = useCalendarUi()
  const { t } = useTranslation()
  const a = ui.actions
  const code = entryCode(entry)
  const isSeries = entry.event.type === 'Series'
  const block = a.requestBlock(entry, ui.requested)
  const requestLabel =
    block === 'library'
      ? t('web_calendar_request_in_library')
      : block === 'requested'
        ? t('web_calendar_request_requested')
        : block === 'unlinked'
          ? t('web_calendar_request_unlinked')
          : block === 'notAllowed' || block === 'noId'
            ? t('web_calendar_request_not_allowed')
            : t('web_calendar_request')
  const run = (fn: () => unknown) => () => {
    onClose()
    void fn()
  }
  return (
    <div className={styles.menu} data-calendar-menu={entry.key}>
      <div className={styles.caption}>
        <span dir="auto" className={clsx(cal.title, styles.captionTitle)}>
          {entry.event.title}
        </span>
        {code && (
          <>
            <span aria-hidden>{'·'}</span>
            <bdi dir="ltr">{code}</bdi>
          </>
        )}
      </div>
      <EntryMenuItem icon={<CalIcon name="play" size={16} />} disabled={!a.canPlay(entry)} onClick={run(() => a.play(entry))} id="play">
        {a.canPlay(entry) ? t('web_calendar_play') : t('web_calendar_play_unavailable')}
      </EntryMenuItem>
      <EntryMenuItem icon={<CalIcon name="info" size={18} />} onClick={run(() => ui.openDetails(entry))} id="details">
        {t('web_calendar_details')}
      </EntryMenuItem>
      <EntryMenuItem icon={<span className={cal.mirror}><CalIcon name="arrow" size={18} /></span>} onClick={run(() => a.goToTitle(entry))} id="title">
        {isSeries ? t('web_calendar_go_show') : t('web_calendar_go_film')}
      </EntryMenuItem>
      {isSeries && (
        <EntryMenuItem icon={<CalIcon name="episode" size={18} />} disabled={!a.canGoToEpisode(entry)} onClick={run(() => a.goToEpisode(entry))} id="episode">
          {a.canGoToEpisode(entry) ? t('web_calendar_go_episode') : t('web_calendar_go_episode_unavailable')}
        </EntryMenuItem>
      )}
      <hr className={styles.rule} />
      <EntryMenuItem icon={<CalIcon name="request" size={18} />} disabled={block != null} onClick={run(() => a.request(entry))} id="request">
        {requestLabel}
      </EntryMenuItem>
    </div>
  )
}
