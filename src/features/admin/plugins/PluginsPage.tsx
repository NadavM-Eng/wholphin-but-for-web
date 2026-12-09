// Plugins › Installed (board PL-Installed): four tiles (installed and built in, updates, waiting for a restart, not working), the installed plugins with their picture, version, what they do and their state, "Update to …", Settings and the row menu (Settings, Versions and changelog, Disable or Enable, Uninstall: greyed with its reason for a built-in one), search and a filter; a note on the server's own update task.
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { nav } from '../../../app/nav'
import { usePluginList } from '../api/plugins'
import { useScheduledTasks } from '../api/queries'
import { BlockEmpty, BlockError, BlockLoading } from '../overview/BlockStates'
import { Badge } from '../ui/Badge'
import { DataTable, useDataTable, useSortedRows, type TableColumn } from '../ui/DataTable'
import { LineIcon } from '../ui/LineIcon'
import { DashPage } from '../ui/PageBar'
import { Panel } from '../ui/Panel'
import { RowMenu, useRowContextMenu, type RowMenuItem } from '../ui/RowMenu'
import { Select } from '../ui/Select'
import { StatTile, StatTiles, TileIcon } from '../ui/StatTile'
import { TextInput } from '../ui/TextInput'
import devices from '../devices/Devices.module.css'
import { PluginIcon } from './PluginIcon'
import { PluginsBar } from './PluginsBar'
import styles from './Plugins.module.css'
import { pluginState, type PluginEntry, type PluginState } from './pluginsModel'
import { StateBadge } from './StateBadge'
import { usePluginActions } from './usePluginActions'

type Filter = '' | 'update' | 'restart' | 'broken' | 'builtin' | 'disabled'
const BROKEN: readonly PluginState[] = ['failed', 'notSupported']

export default function PluginsPage() {
  const { t } = useTranslation()
  const { list, packagesFailed } = usePluginList()
  const tasks = useScheduledTasks()
  const go = useNavigate()
  const actions = usePluginActions()
  const context = useRowContextMenu(t('web_admin_plugins_row_menu'))
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('')

  const installed = useMemo(() => (list ?? []).filter((e) => e.installed), [list])
  const q = query.trim().toLocaleLowerCase()
  const shown = installed.filter((e) => {
    const s = pluginState(e)
    if (q && !`${e.name} ${e.description}`.toLocaleLowerCase().includes(q)) return false
    if (filter === 'update') return !!e.update
    if (filter === 'restart') return s === 'restart'
    if (filter === 'broken') return BROKEN.includes(s)
    if (filter === 'builtin') return e.builtIn
    if (filter === 'disabled') return s === 'disabled'
    return true
  })
  const menu = (e: PluginEntry): RowMenuItem[] => {
    const s = pluginState(e)
    return [
      { id: 'settings', label: t('web_admin_plugins_settings'), icon: 'settings', run: () => void go(nav.admin.plugin(e.id)) },
      { id: 'versions', label: t('web_admin_plugins_versions_changelog'), icon: 'clock', run: () => void go(`${nav.admin.plugin(e.id)}#versions`) },
      s === 'disabled'
        ? { id: 'enable', label: t('web_admin_plugins_enable'), icon: 'ok', run: () => actions.enable(e) }
        : { id: 'disable', label: t('web_admin_plugins_disable'), icon: 'block', disabled: s === 'restart', run: () => actions.disable(e) },
      { id: 'uninstall', label: t('web_admin_plugins_uninstall'), icon: 'trash', danger: true, disabled: e.builtIn, reason: e.builtIn ? t('web_admin_plugins_built_in_reason') : undefined, run: () => actions.uninstall(e) },
    ]
  }
  const columns: TableColumn<PluginEntry>[] = [
    {
      id: 'plugin',
      header: t('web_admin_plugins_col_plugin'),
      width: 560,
      sortValue: (e) => e.name,
      cell: (e) => (
        <span className={styles.pluginCell}>
          <PluginIcon id={e.id} name={e.name} image={e.pkg?.imageUrl} />
          <span className={styles.pluginText}>
            <span>
              <Link to={nav.admin.plugin(e.id)} className={styles.pluginName} dir="auto" data-focusable data-admin-plugin-link={e.id}>
                {e.name}
              </Link>
              <span className={styles.version}>{e.installed?.Version}</span>
            </span>
            <span className={styles.pluginDesc} dir="auto" data-tip={e.description} data-tip-when="overflow">
              {e.description}
            </span>
          </span>
        </span>
      ),
    },
    {
      id: 'status',
      header: t('web_admin_plugins_col_status'),
      width: 340,
      sortValue: (e) => ['failed', 'notSupported', 'restart', 'disabled', 'active'].indexOf(pluginState(e)),
      cell: (e) => (
        <span className={styles.badges}>
          <StateBadge state={pluginState(e)} />
          {e.builtIn && <Badge>{t('web_admin_plugins_built_in')}</Badge>}
          {e.update && pluginState(e) !== 'restart' && (
            <button type="button" className={styles.updateLink} onClick={() => actions.install(e, e.update!)} data-focusable data-admin-plugin-update={e.id}>
              {t('web_admin_plugins_update_to', { p1: e.update.version })}
            </button>
          )}
        </span>
      ),
    },
    {
      id: 'actions',
      header: '',
      width: 160,
      fixed: true,
      align: 'end',
      cell: (e) => (
        <span className={devices.rowActions}>
          <Link to={nav.admin.plugin(e.id)} className={devices.rowAction} data-focusable data-admin-plugin-settings={e.id}>
            {t('web_admin_plugins_settings')}
          </Link>
          <RowMenu items={menu(e)} label={t('web_admin_plugins_more_for', { p1: e.name })} />
        </span>
      ),
    },
  ]
  const table = useDataTable('plugins', t('web_admin_plugins_installed'), columns, { id: 'plugin', desc: false })
  const sorted = useSortedRows(table, shown)
  const updateTask = (tasks.data ?? []).find((x) => x.Key === 'PluginUpdates')

  const n = (v: number) => (list ? String(v) : '–')
  return (
    <DashPage name="plugins">
      <PluginsBar />
      <StatTiles label={t('web_admin_plugins_tiles')}>
        <StatTile name="installed" icon={<TileIcon>{ICONS.plugin}</TileIcon>} value={n(installed.length)} caption={t('web_admin_plugins_tile_installed', { count: installed.filter((e) => e.builtIn).length })} onClick={() => setFilter('')} pressed={filter === ''} />
        <StatTile name="updates" icon={<TileIcon>{ICONS.download}</TileIcon>} value={n(installed.filter((e) => e.update).length)} caption={t('web_admin_plugins_tile_updates')} onClick={() => setFilter(filter === 'update' ? '' : 'update')} pressed={filter === 'update'} />
        <StatTile name="restart" icon={<TileIcon>{ICONS.warn}</TileIcon>} value={n(installed.filter((e) => pluginState(e) === 'restart').length)} caption={t('web_admin_plugins_tile_restart')} onClick={() => setFilter(filter === 'restart' ? '' : 'restart')} pressed={filter === 'restart'} />
        <StatTile name="broken" problem icon={<TileIcon>{ICONS.failed}</TileIcon>} value={n(installed.filter((e) => BROKEN.includes(pluginState(e))).length)} caption={t('web_admin_plugins_tile_broken')} onClick={() => setFilter(filter === 'broken' ? '' : 'broken')} pressed={filter === 'broken'} />
      </StatTiles>
      <Panel
        name="installed"
        title={t('web_admin_plugins_installed')}
        end={
          <div className={devices.filters} role="group" aria-label={t('web_admin_plugins_filters')}>
            <span className={devices.search}>
              <LineIcon name="search" className={devices.searchIcon} />
              <TextInput value={query} onChange={setQuery} label={t('web_admin_plugins_search_installed')} placeholder={t('web_admin_plugins_search_installed')} width={280} className={devices.searchInput} name="search" />
            </span>
            <Select
              value={filter}
              onChange={(v) => setFilter(v as Filter)}
              options={(['', 'update', 'restart', 'broken', 'disabled', 'builtin'] as const).map((f) => ({ value: f, label: t(`web_admin_plugins_filter_${f || 'all'}`) }))}
              label={t('web_admin_plugins_filter')}
              width={200}
              name="plugin-filter"
            />
          </div>
        }
      >
        {!list ? (
          <BlockLoading />
        ) : shown.length === 0 ? (
          <BlockEmpty text={t('web_admin_plugins_none_match')} icon="search" />
        ) : (
          <div className={devices.tableBlock}>
            <DataTable
              table={table}
              rows={sorted}
              rowKey={(e) => e.id}
              className={styles.pluginTable}
              rowProps={(e) => ({
                'data-admin-plugin': e.id,
                'data-state': pluginState(e),
                onContextMenu: (ev) => context.open(ev, menu(e)),
              })}
              rowMenu={(e) => ({ items: menu(e), label: t('web_admin_plugins_more_for', { p1: e.name }) })}
            />
            {context.menu}
          </div>
        )}
        {packagesFailed && <BlockError onRetry={() => undefined} reason={t('web_admin_plugins_catalogue_failed')} />}
        <p className={styles.footNote}>
          <LineIcon name="info" size={16} />
          <span>
            {t('web_admin_plugins_auto_update')}{' '}
            {updateTask?.Id && (
              <Link to={nav.admin.task(updateTask.Id)} className={styles.inlineLink} data-focusable>
                {t('web_admin_plugins_task_link')}
              </Link>
            )}
          </span>
        </p>
      </Panel>
      {actions.dialogs}
    </DashPage>
  )
}

const ICONS = {
  plugin: <path d="M10 4h4v3a2 2 0 1 0 4 0V4h2v6h-3a2 2 0 1 0 0 4h3v6h-6v-3a2 2 0 1 0-4 0v3H4v-6h3a2 2 0 1 0 0-4H4V4z" />,
  download: <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  warn: <path d="M12 4l9 16H3zM12 10v4M12 17v.5" />,
  failed: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9l6 6M15 9l-6 6" />
    </>
  ),
}
