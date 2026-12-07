// One playing session as a compact line of Now playing on a busy server (design D): method dot, who, what, a thin bar; Pause, Stop and Message take the bar's place on hover, keyboard focus or a tap.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { nav } from '../../../app/nav'
import type { NowPlayingRow } from '../api/nowPlaying'
import { clampPercent } from '../ui/ProgressBar2'
import styles from './Dash.module.css'
import { SessionActions } from './SessionActions'
import { streamKind, streamTitle } from './dashModel'

export function CompactStreamRow({ row, ownDeviceId }: { row: NowPlayingRow; ownDeviceId: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const user = row.userName ?? t('web_admin_overview_unknown_user')
  const { title, detail } = streamTitle(row, t)
  const kind = streamKind(row)
  // one line has no room for "Film": only an episode keeps its short detail (design D)
  const what = detail && row.itemType !== 'Movie' ? `${title} · ${detail}` : title
  const kindLabel =
    kind === 'transcode'
      ? t('web_admin_overview_method_transcode')
      : kind === 'paused'
        ? t('web_admin_overview_playing_paused')
        : t(row.playMethod === 'DirectStream' ? 'web_admin_overview_method_direct_stream' : 'web_admin_overview_method_direct_play')
  return (
    <div
      className={styles.compact}
      data-open={open || undefined}
      data-admin-session={row.sessionId}
      data-play-method={row.playMethod ?? undefined}
      // a tap on the line (not on its link or buttons) shows the buttons; touch has no hover
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a,button')) return
        setOpen((o) => !o)
      }}
      onMouseLeave={() => setOpen(false)}
    >
      <span className={styles.kindDot} data-kind={kind} role="img" aria-label={kindLabel} data-tip={kindLabel} />
      <span className={styles.compactWho} dir="auto" data-tip={t('web_admin_overview_client_device', { p1: row.client ?? '', p2: row.deviceName ?? '' })}>
        {user}
      </span>
      {row.itemId ? (
        <Link to={nav.item(row.itemId)} className={styles.compactWhat} dir="auto" data-tip={what} data-tip-when="overflow" aria-label={t('web_admin_overview_open_item', { p1: title })} data-focusable>
          {what}
        </Link>
      ) : (
        <span className={styles.compactWhat} dir="auto" data-tip={what} data-tip-when="overflow">
          {what}
        </span>
      )}
      <span className={styles.compactEnd}>
        <span className={styles.compactTrack} aria-hidden="true">
          <span className={styles.compactFill} data-kind={kind} style={{ inlineSize: `${clampPercent(row.positionPercent)}%` }} />
        </span>
        <span className={styles.compactActions} role="group" aria-label={t('web_admin_overview_session_actions', { p1: user })}>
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
        </span>
      </span>
    </div>
  )
}
