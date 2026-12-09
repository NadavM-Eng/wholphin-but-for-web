// Maintenance › Scheduled tasks (board M-Tasks, revised to a plain table): four tiles, and every task in one sortable table (Task, Category with "From plugin", Last ran, Took, Result) with search, a filter and the Columns menu; a running task shows its progress and Stop, the others Run now; a row opens the task.
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { nav } from '../../../app/nav'
import { useScheduledTasks, visibleTasks } from '../api/queries'
import { useStartTask, useStopTask } from '../api/serverActions'
import { BlockEmpty, BlockError, BlockLoading } from '../overview/BlockStates'
import { useNow } from '../overview/useNow'
import { isForbiddenError } from '../shell/gate'
import { AdminConfirm } from '../ui/AdminConfirm'
import { AdminForbidden } from '../ui/AdminForbidden'
import { Badge } from '../ui/Badge'
import { ColumnsMenu } from '../ui/ColumnsMenu'
import { DataTable, useDataTable, useSortedRows, type TableColumn } from '../ui/DataTable'
import { LineIcon } from '../ui/LineIcon'
import { DashPage } from '../ui/PageBar'
import { Panel } from '../ui/Panel'
import { ProgressBar2 } from '../ui/ProgressBar2'
import { Select } from '../ui/Select'
import { StatTile, StatTiles, TileIcon } from '../ui/StatTile'
import { TextInput } from '../ui/TextInput'
import devices from '../devices/Devices.module.css'
import { MaintenanceBar } from './MaintenanceBar'
import styles from './Maintenance.module.css'
import { categoryLabel, taskRow, tookText, whenText, type TaskRow } from './maintenanceModel'

type Filter = '' | 'running' | 'failed' | 'plugins'

export default function TasksPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const tasks = useScheduledTasks()
  const start = useStartTask()
  const stop = useStopTask()
  const now = useNow()
  const go = useNavigate()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('')
  const [stopping, setStopping] = useState<TaskRow | null>(null)

  const rows = useMemo(() => visibleTasks(tasks.data).map(taskRow), [tasks.data])
  const q = query.trim().toLocaleLowerCase(lang)
  const list = rows.filter(
    (r) =>
      (!q || `${r.name} ${r.category} ${categoryLabel(r.category, t)}`.toLocaleLowerCase(lang).includes(q)) &&
      (filter === '' || (filter === 'running' && r.result === 'running') || (filter === 'failed' && r.result === 'failed') || (filter === 'plugins' && r.fromPlugin)),
  )

  const columns = useMemo((): TableColumn<TaskRow>[] => {
    const result = (r: TaskRow) => (r.result === 'running' ? -1 : r.result === 'failed' ? 0 : r.result === 'never' ? 2 : 1)
    return [
      {
        id: 'task',
        header: t('web_admin_maint_col_task'),
        width: 300,
        sortValue: (r) => r.name,
        cell: (r) => (
          <Link to={nav.admin.task(r.id)} className={styles.taskName} dir="auto" data-tip={r.name} data-tip-when="overflow" data-focusable data-admin-task-link={r.id}>
            {r.name}
          </Link>
        ),
      },
      {
        id: 'category',
        header: t('web_admin_maint_col_category'),
        width: 260,
        sortValue: (r) => r.category,
        cell: (r) => (
          <span className={styles.category}>
            <span dir="auto">{categoryLabel(r.category, t)}</span>
            {r.fromPlugin && <Badge>{t('web_admin_maint_from_plugin')}</Badge>}
          </span>
        ),
      },
      {
        id: 'last',
        header: t('web_admin_maint_col_last'),
        width: 180,
        sortValue: (r) => r.lastRan,
        firstDesc: true,
        cell: (r) => <span className={styles.muted}>{r.lastRan ? whenText(r.lastRan, now, lang) : t('web_admin_maint_never')}</span>,
      },
      { id: 'took', header: t('web_admin_maint_col_took'), width: 100, sortValue: (r) => r.took, cell: (r) => <span className={styles.muted}>{r.result === 'running' || r.took == null ? '–' : tookText(r.took, i18n.language)}</span> },
      {
        id: 'result',
        header: t('web_admin_maint_col_result'),
        width: 220,
        sortValue: result,
        cell: (r) =>
          r.result === 'running' ? (
            <span className={styles.running}>
              <ProgressBar2 value={r.percent ?? 0} label={r.name} size={6} className={styles.bar} />
              <span className={styles.pct}>{r.cancelling ? t('web_admin_overview_task_cancelling') : r.percent != null ? `${Math.round(r.percent)}%` : t('web_admin_overview_task_waiting')}</span>
            </span>
          ) : r.result === 'failed' ? (
            <Badge tone="err">{t('web_admin_maint_failed')}</Badge>
          ) : (
            <span className={styles.muted}>{t(r.result === 'cancelled' ? 'web_admin_maint_cancelled' : r.result === 'never' ? 'web_admin_maint_never' : 'web_admin_maint_completed')}</span>
          ),
      },
      {
        id: 'actions',
        header: '',
        width: 130,
        fixed: true,
        align: 'end',
        cell: (r) =>
          r.result === 'running' ? (
            !r.cancelling && (
              <button type="button" className={devices.rowAction} style={{ opacity: 1 }} onClick={() => setStopping(r)} data-focusable data-admin-task-action="stop">
                {t('web_admin_overview_stop')}
              </button>
            )
          ) : (
            <button type="button" className={devices.rowAction} onClick={() => start.mutate(r.id)} data-focusable data-admin-task-action="run">
              <LineIcon name="play" />
              {t('web_admin_maint_run_now')}
            </button>
          ),
      },
    ]
  }, [t, now, lang, start])
  const table = useDataTable('tasks', t('web_admin_maint_tab_tasks'), columns, { id: 'category', desc: false })
  const sorted = useSortedRows(table, list)

  if (tasks.isError && isForbiddenError(tasks.error)) return <AdminForbidden />

  const has = !!tasks.data
  const n = (v: number) => (has ? String(v) : '–')
  const pluginTasks = rows.filter((r) => r.fromPlugin)
  const pluginCount = new Set(pluginTasks.map((r) => r.category)).size
  return (
    <DashPage name="tasks">
      <MaintenanceBar />
      <StatTiles label={t('web_admin_maint_tiles')}>
        <StatTile name="tasks" icon={<TileIcon>{ICONS.clock}</TileIcon>} value={n(rows.length)} caption={t('web_admin_maint_tile_tasks')} onClick={() => setFilter('')} pressed={filter === ''} />
        <StatTile name="running" icon={<TileIcon>{ICONS.refresh}</TileIcon>} value={n(rows.filter((r) => r.result === 'running').length)} caption={t('web_admin_maint_tile_running')} onClick={() => setFilter(filter === 'running' ? '' : 'running')} pressed={filter === 'running'} />
        <StatTile name="failed" problem icon={<TileIcon>{ICONS.failed}</TileIcon>} value={n(rows.filter((r) => r.result === 'failed').length)} caption={t('web_admin_maint_tile_failed')} onClick={() => setFilter(filter === 'failed' ? '' : 'failed')} pressed={filter === 'failed'} />
        <StatTile name="plugins" icon={<TileIcon>{ICONS.plugin}</TileIcon>} value={n(pluginTasks.length)} caption={t('web_admin_maint_tile_plugins', { count: pluginCount })} onClick={() => setFilter(filter === 'plugins' ? '' : 'plugins')} pressed={filter === 'plugins'} />
      </StatTiles>
      <Panel
        name="tasks"
        title={t('web_admin_maint_tab_tasks')}
        end={
          <div className={devices.filters} role="group" aria-label={t('web_admin_maint_filters')}>
            <span className={devices.search}>
              <LineIcon name="search" className={devices.searchIcon} />
              <TextInput value={query} onChange={setQuery} label={t('web_admin_maint_search')} placeholder={t('web_admin_maint_search')} width={220} className={devices.searchInput} name="search" />
            </span>
            <Select
              value={filter}
              onChange={(v) => setFilter(v as Filter)}
              options={[
                { value: '', label: t('web_admin_maint_filter_all') },
                { value: 'running', label: t('web_admin_maint_filter_running') },
                { value: 'failed', label: t('web_admin_maint_filter_failed') },
                { value: 'plugins', label: t('web_admin_maint_filter_plugins') },
              ]}
              label={t('web_admin_maint_filter')}
              width={180}
              name="task-filter"
            />
            <ColumnsMenu table={table} />
          </div>
        }
      >
        {tasks.isError && !tasks.data ? (
          <BlockError onRetry={() => void tasks.refetch()} />
        ) : !tasks.data ? (
          <BlockLoading />
        ) : list.length === 0 ? (
          <BlockEmpty text={t('web_admin_maint_none_match')} icon="search" />
        ) : (
          <div className={devices.tableBlock}>
            <DataTable
              table={table}
              rows={sorted}
              rowKey={(r) => r.id}
              rowProps={(r) => ({
                'data-admin-task': r.id,
                'data-state': r.result,
                onClick: (e) => !(e.target as Element).closest('a, button') && void go(nav.admin.task(r.id)),
              })}
            />
            <div className={devices.footer}>
              <span>{t('web_admin_maint_footer', { count: list.length, p1: table.sortColumn?.header ?? '' })}</span>
            </div>
          </div>
        )}
      </Panel>
      <AdminConfirm
        open={stopping != null}
        title={t('web_admin_overview_stop_title')}
        body={stopping ? t('web_admin_maint_stop_body', { p1: stopping.name, p2: stopping.percent != null ? Math.round(stopping.percent) : 0 }) : null}
        cancelLabel={t('web_admin_api_cancel')}
        confirmLabel={t('web_admin_overview_stop_confirm')}
        onCancel={() => setStopping(null)}
        onConfirm={() => {
          if (stopping) stop.mutate(stopping.id)
          setStopping(null)
        }}
      />
    </DashPage>
  )
}

const ICONS = {
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 12a8 8 0 1 1-2.3-5.7" />
      <path d="M20 4v5h-5" />
    </>
  ),
  failed: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9l6 6M15 9l-6 6" />
    </>
  ),
  plugin: <path d="M10 4h4v3a2 2 0 1 0 4 0V4h2v6h-3a2 2 0 1 0 0 4h3v6h-6v-3a2 2 0 1 0-4 0v3H4v-6h3a2 2 0 1 0 0-4H4V4z" />,
}
