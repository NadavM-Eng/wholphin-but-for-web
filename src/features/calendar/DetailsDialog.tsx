// The details of a release: poster, title, episode line or "2026 · Film", type and "In your library" / "Requested", the date and time in the person's zone, the overview, and Play / Go to show or film / Request.
import { CalButton } from './CalButton'
import cal from './calendar.module.css'
import { isRequested } from './calendarEntries'
import { formatRelative, formatWhen } from './calendarFormat'
import { useCalendarUi } from './calendarUiContext'
import { CalIcon } from './CalIcon'
import styles from './DetailsDialog.module.css'
import { DetailsPoster } from './DetailsPoster'
import { finaleLabel, typeLabel } from './entryText'
import { EpisodeLine } from './EpisodeLine'
import { TypeMark } from './TypeMark'
import type { CalendarEntry } from './types'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

export type DetailsDialogProps = {
  entry: CalendarEntry
  onClose: () => void
}

export function DetailsDialog({ entry, onClose }: DetailsDialogProps) {
  const ui = useCalendarUi()
  const { t } = useTranslation()
  const a = ui.actions
  const e = entry.event
  const isSeries = e.type === 'Series'
  const requested = isRequested(entry, ui.requested) || a.requestBlock(entry, ui.requested) === 'requested'
  const block = a.requestBlock(entry, ui.requested)
  // Request is offered only when Seerr is set up and the title is neither in the library nor requested.
  const showRequest = block === null || (block === 'requested' && a.sent.size > 0)
  const finale = finaleLabel(t, entry.finale)
  const when = formatWhen(entry.at, entry.allDay, ui.locale)
  const note = entry.allDay
    ? t('web_calendar_film_date_only')
    : t(entry.at <= ui.now ? 'web_calendar_your_time_past' : 'web_calendar_your_time_future', { when: formatRelative(entry.at, ui.now, ui.locale) })
  const run = (fn: () => unknown) => () => {
    onClose()
    void fn()
  }
  const head = (
    <>
      <h2 dir="auto" className={clsx(cal.title, styles.title, ui.phone ? styles.titlePhone : styles.titleWide)}>
        {e.title}
      </h2>
      <EpisodeLine entry={entry} film="year" className={styles.episode} />
      <div className={styles.meta}>
        <span className={styles.type}>
          <TypeMark kind={entry.kind} hollow={e.monitored === false} />
          {typeLabel(t, entry.kind)}
        </span>
        {finale && <span className={cal.secondary}>{finale}</span>}
        {entry.available ? (
          <span className={styles.library}>
            <CalIcon name="play" size={12} />
            {t('web_calendar_in_library')}
          </span>
        ) : requested ? (
          <span className={styles.requested}>{t('web_calendar_requested')}</span>
        ) : null}
      </div>
    </>
  )
  const rest = (
    <>
      {ui.phone ? (
        <p className={styles.whenPhone}>
          {when}
          {!entry.allDay && ` · ${t('web_calendar_your_time_short')}`}
        </p>
      ) : (
        <div>
          <p className={styles.when}>{when}</p>
          <p className={clsx(cal.secondary, styles.note)}>{note}</p>
        </div>
      )}
      {e.overview && (
        <p dir="auto" className={clsx(cal.para, cal.secondary, styles.overview)}>
          {e.overview}
        </p>
      )}
      <div className={styles.buttons}>
        {a.canPlay(entry) && (
          <CalButton variant="filled" size={ui.phone ? 48 : 40} fullWidth={ui.phone} icon={<CalIcon name="play" size={16} />} onClick={run(() => a.play(entry))} data-calendar-action="play">
            {t('web_calendar_play')}
          </CalButton>
        )}
        <CalButton
          size={ui.phone ? 48 : 40}
          fullWidth={ui.phone}
          icon={ui.phone ? undefined : <span className={cal.mirror}><CalIcon name="arrow" size={16} /></span>}
          onClick={run(() => a.goToTitle(entry))}
          data-calendar-action="title"
        >
          {isSeries ? t('web_calendar_go_show') : t('web_calendar_go_film')}
        </CalButton>
        {showRequest && (
          <CalButton
            size={ui.phone ? 48 : 40}
            fullWidth={ui.phone}
            disabled={block === 'requested'}
            icon={<CalIcon name="bell" size={16} />}
            onClick={() => void a.request(entry)}
            data-calendar-action="request"
          >
            {block === 'requested' ? t('web_calendar_requested') : t('web_calendar_request')}
          </CalButton>
        )}
      </div>
    </>
  )
  if (ui.phone)
    return (
      <div className={clsx(styles.details, styles.phone)} data-calendar-details={entry.key}>
        <div className={styles.top}>
          <DetailsPoster entry={entry} />
          <div className={styles.head}>{head}</div>
        </div>
        {rest}
      </div>
    )
  return (
    <div className={styles.details} data-calendar-details={entry.key}>
      <DetailsPoster entry={entry} />
      <div className={styles.body}>
        {head}
        {rest}
      </div>
      <CalButton variant="bare" label={t('web_calendar_close')} className={styles.close} onClick={onClose} icon={<CalIcon name="close" />} />
    </div>
  )
}

/** The Jellyfin poster when the server matched the title, else the outside image the plugin sent, else the title on a plain block. */
