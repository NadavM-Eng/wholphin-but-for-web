// Admin › Statistics (board "Statistics (admin)"): who asked for what in Seerr and who watched it. Four tiles that filter, the requests with the requester's and others' watching, each person's requests; period and person in the address; read again every 10 minutes or on Refresh. Without Seerr's requests, Jellyfin's part only.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { nav } from '../../../app/nav'
import { BlockError } from '../overview/BlockStates'
import { useNow } from '../overview/useNow'
import { AdminButton } from '../ui/AdminButton'
import { EmptyState } from '../ui/EmptyState'
import { LineIcon } from '../ui/LineIcon'
import { DashPage, PageBar } from '../ui/PageBar'
import { Select } from '../ui/Select'
import { StatTile, StatTiles, TileIcon } from '../ui/StatTile'
import { JellyfinOnlyStats } from './JellyfinOnlyStats'
import { PeoplePanel } from './PeoplePanel'
import { RequestsPanel } from './RequestsPanel'
import styles from './Statistics.module.css'
import { buildRows, byRequester, CHIPS, OLDER_THAN_DAYS, percent, PERIODS, scope, SORTS, tiles as tileFigures, type Chip, type Period, type Sort } from './statsModel'
import { useStatistics } from './useStatistics'

const ICONS = {
  film: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="1.5" />
      <path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4" />
    </>
  ),
  check: <path d="M4.5 12.5l5 5L19.5 7" />,
  people: <path d="M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.4 3.5 5.2" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
}

const pick = <T extends string | number>(list: readonly T[], raw: string | null, fallback: T): T => (list.map(String).includes(raw ?? '') ? (list.find((x) => String(x) === raw) as T) : fallback)

/** "4 minutes ago" for the bar's update line. */
function since(ms: number, now: number, lang: string): string {
  const min = Math.max(0, Math.round((now - ms) / 60_000))
  const rel = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  return min < 60 ? rel.format(-min, 'minute') : rel.format(-Math.round(min / 60), 'hour')
}

export default function StatisticsPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const now = useNow()
  const data = useStatistics()
  const [params, setParams] = useSearchParams()
  const period = pick<Period>(PERIODS, params.get('days'), 90)
  const person = params.get('who') || null
  const chip = pick<Chip>(CHIPS, params.get('show'), 'all')
  const olderThan = pick<number>(OLDER_THAN_DAYS, params.get('older'), 30)
  const sort = pick<Sort>(SORTS, params.get('sort'), 'newest')
  const set = (next: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(next)) {
          if (v == null) out.delete(k)
          else out.set(k, v)
        }
        return out
      },
      { replace: true },
    )

  const rows = useMemo(
    () => (data.requests ? buildRows(data.requests, data.items, data.views, data.people, data.titles, t('web_admin_stats_unknown_title')) : []),
    [data.requests, data.items, data.views, data.people, data.titles, t],
  )
  const scoped = useMemo(() => scope(rows, period, person, now), [rows, period, person, now])
  const figures = useMemo(() => tileFigures(scoped, now), [scoped, now])
  const people = useMemo(() => byRequester(scope(rows, period, null, now)), [rows, period, now])
  const requesters = useMemo(() => byRequester(rows).map((p) => p.person).sort((a, b) => a.name.localeCompare(b.name, lang)), [rows, lang])

  const full = data.mode === 'full'
  const updated = data.updatedAt ? t(full ? 'web_admin_stats_updated' : 'web_admin_stats_updated_jf', { p1: since(data.updatedAt, now, lang) }) : null
  const show = (c: Chip, older?: number) => ({
    onClick: () => set({ show: chip === c && c !== 'all' ? null : c === 'all' ? null : c, older: older != null ? String(older) : null }),
    pressed: chip === c,
  })

  return (
    <DashPage name="statistics">
      <PageBar
        title={t('web_admin_stats_title')}
        end={
          <>
            {updated && <span className={styles.updated}>{updated}</span>}
            <AdminButton kind="text" onClick={data.refresh} data-admin-action="stats-refresh">
              <LineIcon name="refresh" />
              {t('web_admin_stats_refresh')}
            </AdminButton>
          </>
        }
      >
        <Select
          value={String(period)}
          onChange={(v) => set({ days: v === '90' ? null : v })}
          options={PERIODS.map((d) => ({ value: String(d), label: t(`web_admin_stats_period_${d}`) }))}
          label={t('web_admin_stats_period')}
          width={190}
          className={styles.barSelect}
          name="stats-period"
        />
        {full && (
          <Select
            value={person ?? ''}
            onChange={(v) => set({ who: v || null })}
            options={[{ value: '', label: t('web_admin_stats_everyone') }, ...requesters.map((p) => ({ value: p.id, label: p.name }))]}
            label={t('web_admin_stats_person')}
            width={190}
            className={styles.barSelect}
            name="stats-person"
          />
        )}
      </PageBar>

      {data.mode === 'jellyfinOnly' ? (
        <JellyfinOnlyStats days={period} person={person} />
      ) : data.error && !data.requests ? (
        <BlockError onRetry={data.refresh} />
      ) : data.loading ? (
        <EmptyState icon="clock" title={data.progress ? t('web_admin_stats_loading', { p1: data.progress.page, p2: data.progress.pages }) : '…'} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon="empty"
          title={t('web_admin_stats_empty_title')}
          hint={t('web_admin_stats_empty_body')}
          action={
            <Link to={nav.requests()} className={styles.bannerLink} data-focusable>
              {t('web_admin_stats_open_requests')}
            </Link>
          }
        />
      ) : (
        <>
          <StatTiles label={t('web_admin_stats_tiles')}>
            <StatTile name="requests" icon={<TileIcon>{ICONS.film}</TileIcon>} value={String(figures.requests)} caption={t('web_admin_stats_tile_requests', { p1: figures.arrived })} {...show('all')} />
            <StatTile name="own" icon={<TileIcon>{ICONS.check}</TileIcon>} value={percent(figures.arrived ? figures.own / figures.arrived : null, lang)} caption={t('web_admin_stats_tile_own', { p1: figures.own, p2: figures.arrived })} {...show('own')} />
            <StatTile name="others" icon={<TileIcon>{ICONS.people}</TileIcon>} value={percent(figures.arrived ? figures.others / figures.arrived : null, lang)} caption={t('web_admin_stats_tile_others', { p1: figures.others, p2: figures.arrived })} {...show('others')} />
            <StatTile name="nobody" problem icon={<TileIcon>{ICONS.clock}</TileIcon>} value={String(figures.stale)} caption={t('web_admin_stats_tile_nobody')} {...show('nobody', 30)} />
          </StatTiles>
          <RequestsPanel
            rows={scoped}
            now={now}
            chip={chip}
            olderThan={olderThan}
            sort={sort}
            onChip={(c) => set({ show: c === 'all' ? null : c })}
            onOlderThan={(d) => set({ older: d === 30 ? null : String(d) })}
            onSort={(s) => set({ sort: s === 'newest' ? null : s })}
          />
          <PeoplePanel people={people} now={now} />
        </>
      )}
    </DashPage>
  )
}
