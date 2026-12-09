// Statistics when Seerr's requests are out of reach (no Seerr, not linked, or an account that sees only its own requests): a note saying why, and what Jellyfin alone knows: plays, hours, the people who watched, and who watches most.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { nav } from '../../../app/nav'
import { useStatsEvents, useStatsUsers } from '../api/statsQueries'
import { BlockEmpty, BlockError, BlockLoading } from '../overview/BlockStates'
import { normaliseId, shortNumber } from '../overview/statsModel'
import { Avatar } from '../ui/Avatar'
import { LineIcon } from '../ui/LineIcon'
import { Panel } from '../ui/Panel'
import { StatTile, StatTiles, TileIcon } from '../ui/StatTile'
import styles from './Statistics.module.css'

const TOP = 8

export function JellyfinOnlyStats({ days, person }: { days: number; person: string | null }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const events = useStatsEvents(days || 3650)
  const users = useStatsUsers()
  const plays = useMemo(() => (events.data?.plays ?? []).filter((p) => person == null || normaliseId(p.userId) === person), [events.data, person])
  const names = useMemo(() => new Map((users.data ?? []).map((u) => [u.id, u.name])), [users.data])
  const top = useMemo(() => {
    const by = new Map<string, number>()
    for (const p of plays) {
      const id = normaliseId(p.userId)
      if (id) by.set(id, (by.get(id) ?? 0) + 1)
    }
    return [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP)
  }, [plays])
  const hours = Math.round(plays.reduce((s, p) => s + (p.seconds ?? 0), 0) / 3600)
  const dash = '–'
  const has = !!events.data
  return (
    <>
      <div className={styles.banner} role="note" data-admin-stats-noseerr>
        <LineIcon name="info" />
        <div>
          <strong>{t('web_admin_stats_noseerr_title')}</strong>
          <p>{t('web_admin_stats_noseerr_body')}</p>
        </div>
        <Link to={nav.requests()} className={styles.bannerLink} data-focusable>
          {t('web_admin_stats_open_requests')}
        </Link>
      </div>
      <StatTiles label={t('web_admin_stats_tiles')}>
        <StatTile name="plays" icon={<TileIcon><path d="M8 5.5v13l10-6.5z" /></TileIcon>} value={has ? shortNumber(plays.length, lang) : dash} caption={t('web_admin_stats_plays', { p1: days || '∞' })} />
        <StatTile name="hours" icon={<TileIcon><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></TileIcon>} value={has && events.data?.source === 'plugin' ? `${shortNumber(hours, lang)} h` : dash} caption={t('web_admin_stats_hours')} />
        <StatTile name="watchers" icon={<TileIcon><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.4 3.5 5.2" /></TileIcon>} value={has ? shortNumber(top.length, lang) : dash} caption={t('web_admin_stats_watchers')} />
      </StatTiles>
      <Panel name="stats-top" title={t('web_admin_stats_top')} sub={t('web_admin_stats_top_note_plays', { p1: days || '∞' })}>
        {events.isError && !events.data ? (
          <BlockError onRetry={() => void events.refetch()} />
        ) : !events.data ? (
          <BlockLoading />
        ) : top.length === 0 ? (
          <BlockEmpty text={t('web_admin_stats_nobody')} />
        ) : (
          <ul className={styles.top}>
            {top.map(([id, n]) => (
              <li key={id}>
                <span className={styles.person}>
                  <Avatar name={names.get(id) ?? '?'} id={id} size={24} />
                  <span dir="auto">{names.get(id) ?? '?'}</span>
                </span>
                <span className={styles.bar} aria-hidden="true">
                  <span className={styles.shareFill} data-tone="own" style={{ inlineSize: `${Math.round((n / (top[0]?.[1] ?? 1)) * 100)}%` }} />
                </span>
                <span>{shortNumber(n, lang)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  )
}
