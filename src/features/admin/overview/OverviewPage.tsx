// The admin Overview (design D, charts): the top bar with filters, four solid tiles, then panels in rows of different widths: plays by library, when people watch, plays per day; plays by app, now playing, sign-ins; media volumes, running tasks.
import { isAllPeople } from '../ui/peopleChoice'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { usePlugins, useScheduledTasks, useSessions, useSystemInfo } from '../api/queries'
import { isForbiddenError } from '../shell/gate'
import { AdminForbidden } from '../ui/AdminForbidden'
import { nav } from '../../../app/nav'
import { PanelLink } from '../ui/PanelLink'
import { AppsChart } from './AppsChart'
import { AttentionDialog } from './AttentionDialog'
import { BlockEmpty, BlockError, BlockLoading } from './BlockStates'
import styles from './Dash.module.css'
import { FilterBar } from './FilterBar'
import { LibraryChart } from './LibraryChart'
import { NowPlayingPanel } from './NowPlayingPanel'
import { activityLink, subjectLink } from './overviewModel'
import { Panel, PanelGrid, PanelNote } from '../ui/Panel'
import { PlaysPerDayChart } from './PlaysPerDayChart'
import { PLAYS_ID } from './sectionIds'
import { SignInsChart } from './SignInsChart'
import { StatTiles } from './StatTiles'
import { TasksSection } from './TasksSection'
import { useOverviewStats, type OverviewStats } from './useOverviewStats'
import { VolumesSection } from './VolumesSection'
import { WatchChart } from './WatchChart'

export default function OverviewPage() {
  const { t } = useTranslation()
  const info = useSystemInfo()
  const tasks = useScheduledTasks()
  const sessions = useSessions()
  const plugins = usePlugins()
  const s = useOverviewStats()
  const [attentionOpen, setAttentionOpen] = useState(false)
  // the watching charts lead to the Activity log's plays for the same period and people
  const plays = activityLink('play', s.filters.days, s.filters.people)

  // A 403 on any read shows the "no permission" message for the whole page (the server decides what an account may read).
  const forbidden = [info, tasks, sessions, plugins].some((q) => q.isError && isForbiddenError(q.error))

  return (
    <div className={styles.page} data-admin-page data-stats-source={s.events?.source}>
      <FilterBar
        filters={s.filters}
        onChange={s.setFilters}
        libraries={s.libraries}
        users={s.users}
        forbidden={forbidden}
      />
      {forbidden ? (
        <AdminForbidden />
      ) : (
        <>
          <StatTiles stats={s.stats} days={s.filters.days} onAttention={() => setAttentionOpen(true)} />
          <PanelGrid>
            <Panel name="libraries" span={3} title={t('web_admin_overview_by_library')} end={<PanelLink to={plays}>{t('web_admin_overview_plays_all')}</PanelLink>}>
              <ChartBody s={s} empty={(st) => st.libraries.length === 0 && !st.librariesPending}>
                {(st) =>
                  st.librariesPending && st.libraries.length === 0 ? (
                    <PanelNote>{t('web_admin_overview_libraries_pending')}</PanelNote>
                  ) : (
                    <LibraryChart rows={st.libraries} methodKnown={st.methodKnown} />
                  )
                }
              </ChartBody>
            </Panel>
            <Panel name="hours" span={4} title={t('web_admin_overview_when')} end={<PanelLink to={plays}>{t('web_admin_overview_plays_all')}</PanelLink>}>
              <ChartBody s={s} empty={(st) => st.totalPlays === 0}>
                {(st) => <WatchChart hours={st.hours} seconds={st.hourSeconds} />}
              </ChartBody>
            </Panel>
            <Panel id={PLAYS_ID} name="per-day" span={5} title={t('web_admin_overview_per_day')} end={<PanelLink to={plays}>{t('web_admin_overview_plays_all')}</PanelLink>}>
              <ChartBody s={s} empty={() => false}>
                {(st) => <PlaysPerDayChart days={st.perDay} />}
              </ChartBody>
            </Panel>
            <Panel name="apps" span={4} title={t('web_admin_overview_by_app')} end={<PanelLink to={subjectLink('devices', nav.admin.devices())}>{t('web_admin_overview_playing_all')}</PanelLink>}>
              <ChartBody s={s} empty={(st) => st.appsKnown && st.totalPlays === 0}>
                {(st) => (st.appsKnown ? <AppsChart apps={st.apps} total={st.totalPlays} /> : <PanelNote>{t('web_admin_overview_needs_plugin')}</PanelNote>)}
              </ChartBody>
            </Panel>
            <NowPlayingPanel />
            <SignInsPanel s={s} />
            <VolumesSection />
            <TasksSection />
          </PanelGrid>
          <SourceNotes s={s} />
          <AttentionDialog open={attentionOpen} onClose={() => setAttentionOpen(false)} />
        </>
      )}
    </div>
  )
}


/** The shared states of a chart panel: loading, failed with Try again, nothing in the period, or the chart. */
function ChartBody({
  s,
  empty,
  emptyKey = 'web_admin_overview_no_plays',
  children,
}: {
  s: OverviewStats
  empty: (st: NonNullable<OverviewStats['stats']>) => boolean
  emptyKey?: string
  children: (st: NonNullable<OverviewStats['stats']>) => ReactNode
}) {
  const { t } = useTranslation()
  if (s.isError) return <BlockError onRetry={s.retry} />
  if (!s.stats) return <BlockLoading />
  if (empty(s.stats)) return <BlockEmpty text={t(emptyKey)} />
  return <>{children(s.stats)}</>
}

function SignInsPanel({ s }: { s: OverviewStats }) {
  const { t } = useTranslation()
  const st = s.stats
  return (
    <Panel
      name="sign-ins"
      span={3}
      title={t('web_admin_overview_signins')}
      end={<PanelLink to={activityLink('signin', s.filters.days, s.filters.people)}>{t('web_admin_overview_signins_all')}</PanelLink>}
    >
      <ChartBody s={s} empty={(x) => x.signInsOk + x.signInsFailed === 0} emptyKey="web_admin_overview_no_signins">
        {(x) => (
          <>
            <div className={styles.legend}>
              <span className={styles.legendItem}>
                <span className={styles.legendSquare} data-tone="ok" aria-hidden="true" />
                {t('web_admin_overview_signed_in')}
              </span>
              {isAllPeople(s.filters.people) && (
                <span className={styles.legendItem}>
                  <span className={styles.legendSquare} data-tone="bad" aria-hidden="true" />
                  {t('web_admin_overview_failed', { count: x.signInsFailed })}
                </span>
              )}
            </div>
            <SignInsChart days={x.signInsPerDay} ok={x.signInsOk} failed={x.signInsFailed} />
          </>
        )}
      </ChartBody>
      {st && !isAllPeople(s.filters.people) && <PanelNote>{t('web_admin_overview_signins_person_note')}</PanelNote>}
    </Panel>
  )
}

/** Page-wide notes under the panels: the plugin failed, or the log was cut. */
function SourceNotes({ s }: { s: OverviewStats }) {
  const { t } = useTranslation()
  const notes: string[] = []
  if (s.events?.pluginFailed) notes.push(t('web_admin_overview_plugin_failed'))
  if (s.events?.partial) notes.push(t('web_admin_overview_partial'))
  if (notes.length === 0) return null
  return (
    <div className={styles.sourceNotes}>
      {notes.map((n) => (
        <PanelNote key={n}>{n}</PanelNote>
      ))}
    </div>
  )
}
