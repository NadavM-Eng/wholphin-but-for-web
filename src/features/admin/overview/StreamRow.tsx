// One playing session as a full row of Now playing (design D): who and what on one line, the two-layer progress bar, then time, play method and the Pause, Stop and Message buttons on one line.
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { nav } from '../../../app/nav'
import type { NowPlayingRow } from '../api/nowPlaying'
import { ProgressBar2 } from '../ui/ProgressBar2'
import styles from './Dash.module.css'
import { clockText } from './overviewModel'
import { streamTitle } from './dashModel'
import { SessionActions } from './SessionActions'
import { TranscodeMethod } from './TranscodeMethod'

export function StreamRow({ row, ownDeviceId }: { row: NowPlayingRow; ownDeviceId: string }) {
  const { t } = useTranslation()
  const user = row.userName ?? t('web_admin_overview_unknown_user')
  const { title, detail } = streamTitle(row, t)
  const tc = row.transcode
  const transcoding = row.playMethod === 'Transcode' && tc != null
  const position = clockText(row.positionTicks)
  const total = clockText(row.runtimeTicks)
  const device = t('web_admin_overview_client_device', { p1: row.client ?? '', p2: row.deviceName ?? '' })
  const direct = row.playMethod === 'DirectPlay' || row.playMethod === 'DirectStream'
  return (
    <div className={styles.stream} data-admin-row data-admin-session={row.sessionId} data-play-method={row.playMethod ?? undefined}>
      <div className={styles.streamHead} data-tip={device}>
        <span className={styles.streamWho} dir="auto">
          {user}
        </span>
        {row.itemId ? (
          <Link to={nav.item(row.itemId)} className={styles.streamTitle} dir="auto" aria-label={t('web_admin_overview_open_item', { p1: title })} data-focusable>
            {title}
          </Link>
        ) : (
          <span className={styles.streamTitle} dir="auto">
            {title}
          </span>
        )}
        {detail && (
          <span className={styles.streamDetail} dir="auto">
            {detail}
          </span>
        )}
      </div>
      <ProgressBar2
        value={row.positionPercent}
        transcoded={transcoding ? (tc.completionPercent ?? undefined) : undefined}
        label={t('web_admin_overview_progress_label', { p1: title })}
        valueText={t('web_admin_overview_position', { p1: position, p2: total })}
      />
      <div className={styles.streamLine}>
        <span className={styles.streamTimes}>
          <span className={styles.strong}>{position}</span>
          {row.runtimeTicks != null && <> / {total}</>}
          {row.isPaused && <span className={styles.muted}> · {t('web_admin_overview_playing_paused')}</span>}
          {transcoding ? (
            <>
              {' · '}
              <TranscodeMethod transcode={tc} inline />
            </>
          ) : direct ? (
            <span className={styles.okText}>
              {' · '}
              {t(row.playMethod === 'DirectPlay' ? 'web_admin_overview_method_direct_play' : 'web_admin_overview_method_direct_stream')}
            </span>
          ) : null}
        </span>
        <SessionActions
          sessionId={row.sessionId}
          playing
          paused={row.isPaused}
          remote={row.supportsRemoteControl}
          canMessage={row.canMessage}
          own={row.deviceId != null && row.deviceId === ownDeviceId}
          title={title}
          user={user}
          device={row.deviceName ?? ''}
          client={row.client ?? ''}
          transcoding={row.playMethod === 'Transcode'}
        />
      </div>
    </div>
  )
}
