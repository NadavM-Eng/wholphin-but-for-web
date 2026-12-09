// The seasons dialog (a bottom sheet on phones, from the shared Dialog): poster and title, "All seasons", one row per season (available or requested ones ticked, grey and locked, with their status), "In 4K" with rights, Cancel and "Request 2 seasons". Used by Request content and the Calendar.
import clsx from 'clsx'
import { useMemo, useState } from 'react'
import { useTranslate } from '../common/useTranslate'
import { fromTv, seerrApi, useSeerrImageContext, useSeerrSession, yearOfDate, type MediaRequest } from '../../api/seerr'
import { Dialog } from '../../ui'
import { CalButton } from '../calendar/CalButton'
import { CalIcon } from '../calendar/CalIcon'
import cal from '../calendar/calendar.module.css'
import { useTitleDetails } from './requestQueries'
import req from './requests.module.css'
import {
  allSeasonsState,
  initialSeasons,
  requestableSeasons,
  seasonCount,
  seasonRows,
  seasonTicked,
  toggleAllSeasons,
  toggleSeasonRow,
} from './requestStatus'
import type { SeasonsTarget } from './requestsUi'
import { ltr, showLine } from './requestText'
import { SeasonCheckRow } from './SeasonCheckRow'
import styles from './SeasonsDialog.module.css'
import { StatusLine } from './StatusLine'

export type SeasonsDialogProps = {
  /** The show; the dialog is open while it is set. */
  target: SeasonsTarget | null
  /** Seasons ticked when it opens (the Calendar: the episode's season; Try again: the last choice). */
  preselect?: readonly number[]
  onClose: () => void
  /** Seerr took the request. */
  onSent: (target: SeasonsTarget, request: MediaRequest) => void
  /** The request failed; `seasons` is what was chosen (for Try again). */
  onFailed: (target: SeasonsTarget, seasons: number[], error: unknown) => void
}

export function SeasonsDialog(props: SeasonsDialogProps) {
  const { t } = useTranslate()
  const { target, onClose } = props
  return (
    <Dialog
      open={target != null}
      onClose={onClose}
      label={target ? t('web_request_seasons_title', { title: target.title }) : undefined}
      variant="basic"
      elevation={1}
      className={clsx(cal.cal, req.req, styles.dialog)}
    >
      {/* a fresh choice every time it opens */}
      {target && <SeasonsBody key={`${target.id}:${(props.preselect ?? []).join(',')}`} {...props} target={target} />}
    </Dialog>
  )
}

function SeasonsBody({ target, preselect, onClose, onSent, onFailed }: SeasonsDialogProps & { target: SeasonsTarget }) {
  const { t } = useTranslate()
  const seerr = useSeerrSession()
  const ctx = useSeerrImageContext()
  const details = useTitleDetails('tv', target.id)
  const tv = details.data
  const normalOk = seerr.flags.requestTvEnabled
  const fourKOk = seerr.flags.request4kTvEnabled
  const partial = seerr.settings?.partialRequestsEnabled !== false
  // only 4K may be asked for: the request is a 4K one, without the box
  const [is4k, setIs4k] = useState(!normalOk && fourKOk)
  const rows = useMemo(() => (tv ? seasonRows(tv, is4k) : []), [tv, is4k])
  const [chosen, setChosen] = useState<Set<number> | null>(null)
  const selected = useMemo(() => chosen ?? initialSeasons(rows, preselect, partial), [chosen, rows, preselect, partial])
  const [busy, setBusy] = useState(false)
  const count = requestableSeasons(rows).filter((n) => selected.has(n)).length
  // the Calendar knows neither: the show's own poster and first year
  const posterUrl = target.posterUrl ?? (tv ? fromTv(ctx, tv).posterUrl : null)
  const year = target.year ?? yearOfDate(tv?.firstAirDate)
  // no picture at all (or it fails): no empty box beside the title; while the show loads, its place is kept
  const [posterFailed, setPosterFailed] = useState<string | null>(null)
  const showPoster = posterUrl ? posterFailed !== posterUrl : details.isPending

  const submit = async () => {
    if (busy || count === 0) return
    const seasons = [...selected].filter((n) => requestableSeasons(rows).includes(n)).sort((a, b) => a - b)
    setBusy(true)
    try {
      const r = await seerrApi.createRequest({ mediaType: 'tv', mediaId: target.id, seasons, is4k: is4k || undefined })
      onSent(target, r)
    } catch (e) {
      onFailed(target, seasons, e)
    } finally {
      setBusy(false)
      onClose()
    }
  }

  return (
    <div className={styles.body} data-request-seasons={target.id}>
      <div className={styles.head}>
        {showPoster && (
          <span className={clsx(req.poster, styles.poster)} aria-hidden>
            {posterUrl && <img src={posterUrl} alt="" onError={() => setPosterFailed(posterUrl)} />}
          </span>
        )}
        <div className={styles.headText}>
          <h2 dir="auto" className={styles.title}>
            {tv?.name ?? target.title}
          </h2>
          <span className={styles.sub}>{showLine(t, year, seasonCount(tv))}</span>
        </div>
      </div>
      <div className={styles.section} role="group" aria-label={t('web_request_all_seasons')}>
        {details.isPending ? (
          <div className={styles.loading} aria-busy="true" aria-label={t('loading')}>
            {[0, 1, 2].map((i) => (
              <span key={i} className={req.bar} />
            ))}
          </div>
        ) : details.isError || !tv ? (
          <div className={styles.error} role="alert">
            <span>{t('web_request_error_title')}</span>
            <CalButton icon={<CalIcon name="refresh" size={16} />} onClick={() => void details.refetch()}>
              {t('web_request_try_again')}
            </CalButton>
          </div>
        ) : (
          <>
            <SeasonCheckRow
              strong
              label={t('web_request_all_seasons')}
              state={allSeasonsState(rows, selected)}
              fixed={!partial || requestableSeasons(rows).length === 0}
              onToggle={() => setChosen(toggleAllSeasons(rows, selected))}
              data-request-season="all"
            />
            {rows.map((s) => (
              <SeasonCheckRow
                key={s.n}
                label={t('web_request_season_n', { n: ltr(s.n) })}
                state={seasonTicked(s) || selected.has(s.n) ? 'on' : 'off'}
                locked={s.locked}
                fixed={!partial}
                onToggle={() => setChosen(toggleSeasonRow(rows, s.n, selected))}
                episodes={s.episodes != null ? t('web_request_episodes', { count: s.episodes }) : null}
                status={s.status !== 'none' ? <StatusLine status={s.status} /> : null}
                data-request-season={String(s.n)}
              />
            ))}
          </>
        )}
      </div>
      {normalOk && fourKOk && (
        <div className={styles.section}>
          <SeasonCheckRow
            label={t('web_request_in_4k')}
            state={is4k ? 'on' : 'off'}
            onToggle={() => {
              setIs4k((v) => !v)
              setChosen(null)
            }}
            data-request-season="4k"
          />
        </div>
      )}
      <div className={styles.buttons}>
        <CalButton onClick={onClose} data-request-action="seasons-cancel">
          {t('web_request_cancel')}
        </CalButton>
        <CalButton variant="filled" disabled={busy || count === 0} onClick={() => void submit()} data-request-action="seasons-submit">
          {count === 0 ? t('web_request_request') : t('web_request_submit_seasons', { count })}
        </CalButton>
      </div>
      <CalButton variant="bare" label={t('web_calendar_close')} className={styles.close} onClick={onClose} icon={<CalIcon name="close" size={18} />} />
    </div>
  )
}
