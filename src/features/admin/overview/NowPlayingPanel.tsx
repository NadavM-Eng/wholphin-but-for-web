// The Overview's "Now playing" panel (design D): full rows up to five streams, the signed-in idle ones as one muted line each; from six streams a summary line and compact rows in a fixed-height list that scrolls, transcoding first.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { nav } from '../../../app/nav'
import { useApi } from '../../../api/session'
import { toNowPlayingRows } from '../api/nowPlaying'
import { useSessions } from '../api/queries'
import { AdminButton } from '../ui/AdminButton'
import { BlockEmpty, BlockError, BlockLoading } from './BlockStates'
import { CompactStreamRow } from './CompactStreamRow'
import { compactOrder, streamKind } from './dashModel'
import styles from './Dash.module.css'
import { isolate } from '../../../lib/bidi'
import { idleSessions, subjectLink } from './overviewModel'
import { Panel } from '../ui/Panel'
import { PLAYING_ID } from './sectionIds'
import { SessionActions } from './SessionActions'
import { BUSY_STREAMS } from './StatTiles'
import { StreamRow } from './StreamRow'

/** Signed-in idle sessions listed under the full rows. */
const IDLE_LINES = 3

export function NowPlayingPanel() {
  const { t } = useTranslation()
  const query = useSessions()
  const playing = useMemo(() => toNowPlayingRows(query.data), [query.data])
  const idle = useMemo(() => idleSessions(query.data), [query.data])
  const ownDeviceId = useApi().deviceInfo.id
  const busy = playing.length >= BUSY_STREAMS
  const all = subjectLink('devices', nav.admin.devices())
  const counts = useMemo(() => {
    const c = { transcode: 0, direct: 0, paused: 0 }
    for (const r of playing) c[streamKind(r)]++
    return c
  }, [playing])

  return (
    <Panel
      id={PLAYING_ID}
      name="now"
      span={5}
      title={t('web_admin_overview_playing')}
      end={
        all ? (
          <AdminButton kind="text" to={all} className={styles.headLink}>
            {busy ? t('web_admin_overview_playing_all_count', { count: playing.length }) : t('web_admin_overview_playing_all')}
          </AdminButton>
        ) : undefined
      }
    >
      {query.isError && !query.data ? (
        <BlockError onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <BlockLoading />
      ) : playing.length === 0 && idle.length === 0 ? (
        <BlockEmpty text={t('web_admin_overview_playing_empty')} />
      ) : busy ? (
        <>
          <div className={styles.nowSummary} data-admin-now-summary>
            <span className={styles.strong}>{t('web_admin_overview_streams_count', { count: playing.length })}</span>
            {counts.transcode > 0 && (
              <span className={styles.legendItem}>
                <span className={styles.kindDot} data-kind="transcode" aria-hidden="true" />
                {t('web_admin_overview_streams_transcoding', { count: counts.transcode })}
              </span>
            )}
            {counts.direct > 0 && (
              <span className={styles.legendItem}>
                <span className={styles.kindDot} data-kind="direct" aria-hidden="true" />
                {t('web_admin_overview_direct_count', { count: counts.direct })}
              </span>
            )}
            {counts.paused > 0 && (
              <span className={styles.legendItem}>
                <span className={styles.kindDot} data-kind="paused" aria-hidden="true" />
                {t('web_admin_overview_paused_count', { count: counts.paused })}
              </span>
            )}
          </div>
          <div className={styles.compactList} role="list" aria-label={t('web_admin_overview_playing')} tabIndex={-1} data-admin-now-list>
            {compactOrder(playing).map((row) => (
              <div role="listitem" key={row.sessionId} data-admin-row>
                <CompactStreamRow row={row} ownDeviceId={ownDeviceId} />
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className={styles.streams}>
          {playing.map((row) => (
            <StreamRow key={row.sessionId} row={row} ownDeviceId={ownDeviceId} />
          ))}
          {idle.slice(0, IDLE_LINES).map((row) => (
            <div key={row.sessionId} className={styles.idleLine} data-admin-idle-session={row.sessionId} data-admin-row>
              {/* a sentence in the page's direction, each value in its own */}
              <span className={styles.idleText}>
                {t('web_admin_overview_idle_line', {
                  p1: isolate(row.userName ?? ''),
                  p2: [row.client, row.deviceName].filter((x): x is string => !!x).map(isolate).join(' · ') || '–',
                })}
              </span>
              <SessionActions sessionId={row.sessionId} playing={false} remote={row.supportsRemoteControl} canMessage={row.canMessage} own={false} user={row.userName} />
            </div>
          ))}
        </div>
      )}
    </Panel>
  )
}
