// Plugins › Catalogue (board PL-Catalogue): every package of the repositories, searchable, by repository and by "for this server" or all versions, with a chip per category and its count; each card has the picture, the name and owner, "Third party" when it is not from the official repository, what it does, and Install, Installed, Update available or "Not for 10.11"; a card opens the plugin's page.
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { nav } from '../../../app/nav'
import { usePluginList, useRepositories } from '../api/plugins'
import { BlockEmpty, BlockError, BlockLoading } from '../overview/BlockStates'
import { Badge } from '../ui/Badge'
import { Chip } from '../ui/Chip'
import { LineIcon } from '../ui/LineIcon'
import { DashPage } from '../ui/PageBar'
import { Panel } from '../ui/Panel'
import { Select } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import devices from '../devices/Devices.module.css'
import { PluginIcon } from './PluginIcon'
import { PluginsBar } from './PluginsBar'
import styles from './Plugins.module.css'
import { isThirdParty, majorMinor, newestCompatible, pluginState, type PluginEntry } from './pluginsModel'
import { usePluginActions } from './usePluginActions'

export default function PluginCatalogPage() {
  const { t } = useTranslation()
  const { list, serverVersion, packagesFailed } = usePluginList()
  const repos = useRepositories()
  const actions = usePluginActions()
  const [query, setQuery] = useState('')
  const [repo, setRepo] = useState('')
  const [allVersions, setAllVersions] = useState(false)
  const [category, setCategory] = useState('')

  const packages = useMemo(() => (list ?? []).filter((e) => e.pkg), [list])
  const repoOf = (e: PluginEntry) => e.pkg?.versions?.[0]?.repositoryUrl ?? null
  const runs = (e: PluginEntry) => newestCompatible(e.pkg ?? undefined, serverVersion) != null
  const q = query.trim().toLocaleLowerCase()
  const base = packages.filter((e) => (!repo || repoOf(e) === repo) && (allVersions || runs(e) || e.installed) && (!q || `${e.name} ${e.description} ${e.owner ?? ''}`.toLocaleLowerCase().includes(q)))
  const cats = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of base) m.set(e.category ?? 'General', (m.get(e.category ?? 'General') ?? 0) + 1)
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [base])
  const shown = category ? base.filter((e) => (e.category ?? 'General') === category) : base
  const catName = (c: string) => t(`web_admin_plugins_cat_${c}`, { defaultValue: c.replace(/([a-z])([A-Z])/g, '$1 $2') })
  const ver = majorMinor(serverVersion)

  const end = (e: PluginEntry) => {
    const s = pluginState(e)
    if (e.installed && e.update) return <Badge tone="pri">{t('web_admin_plugins_update_available')}</Badge>
    if (e.installed) return <Badge tone="ok">{t(s === 'restart' ? 'web_admin_plugins_state_restart' : 'web_admin_plugins_installed_badge')}</Badge>
    const newest = newestCompatible(e.pkg ?? undefined, serverVersion)
    if (!newest) return <Badge>{t('web_admin_plugins_not_for', { p1: ver })}</Badge>
    return (
      <button type="button" className={devices.rowAction} style={{ opacity: 1 }} onClick={() => actions.install(e, newest)} data-focusable data-admin-plugin-install={e.id}>
        <LineIcon name="plus" />
        {t('web_admin_plugins_install')}
      </button>
    )
  }

  return (
    <DashPage name="plugin-catalogue">
      <PluginsBar />
      <Panel name="catalogue" title={category ? t('web_admin_plugins_cat_count', { p1: catName(category), count: shown.length }) : t('web_admin_plugins_all_count', { count: shown.length })}>
        <div className={styles.catTools}>
          <span className={devices.search}>
            <LineIcon name="search" className={devices.searchIcon} />
            <TextInput value={query} onChange={setQuery} label={t('web_admin_plugins_search_catalogue', { count: packages.length })} placeholder={t('web_admin_plugins_search_catalogue', { count: packages.length })} width={260} className={devices.searchInput} name="search" />
          </span>
          <Select value={repo} onChange={setRepo} options={[{ value: '', label: t('web_admin_plugins_all_repos') }, ...(repos.data ?? []).map((r) => ({ value: r.Url ?? '', label: r.Name ?? r.Url ?? '' }))]} label={t('web_admin_plugins_repository')} width={220} name="repository" />
          <Select value={allVersions ? 'all' : 'this'} onChange={(v) => setAllVersions(v === 'all')} options={[{ value: 'this', label: t('web_admin_plugins_for_this', { p1: ver }) }, { value: 'all', label: t('web_admin_plugins_all_versions') }]} label={t('web_admin_plugins_versions')} width={220} name="compat" />
        </div>
        <div className={styles.chips} role="group" aria-label={t('web_admin_plugins_categories')}>
          <Chip on={!category} onClick={() => setCategory('')}>
            {t('web_admin_plugins_cat_all')} <span className={styles.muted}>{base.length}</span>
          </Chip>
          {cats.map(([c, count]) => (
            <Chip key={c} on={category === c} onClick={() => setCategory(category === c ? '' : c)}>
              {catName(c)} <span className={styles.muted}>{count}</span>
            </Chip>
          ))}
        </div>
        {packagesFailed && !list?.some((e) => e.pkg) ? (
          <BlockError onRetry={() => void repos.refetch()} reason={t('web_admin_plugins_catalogue_failed')} />
        ) : !list ? (
          <BlockLoading rows={6} />
        ) : shown.length === 0 ? (
          <BlockEmpty text={t('web_admin_plugins_none_match')} icon="search" />
        ) : (
          <ul className={styles.cards}>
            {shown.map((e) => (
              <li key={e.id} className={styles.card} data-admin-package={e.id}>
                <PluginIcon id={e.id} name={e.name} image={e.pkg?.imageUrl} />
                <span className={styles.cardText}>
                  <span className={styles.cardHead}>
                    <Link to={e.installed ? nav.admin.plugin(e.id) : nav.admin.pluginInstall(e.id)} className={styles.pluginName} dir="auto" data-focusable>
                      {e.name}
                    </Link>
                    {e.owner && <span className={styles.muted}>{t('web_admin_plugins_by', { p1: e.owner })}</span>}
                    {isThirdParty(repoOf(e)) && <Badge tone="warn">{t('web_admin_plugins_third_party')}</Badge>}
                  </span>
                  <span className={styles.cardDesc} dir="auto">
                    {e.description}
                  </span>
                </span>
                <span className={styles.cardEnd}>{end(e)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className={styles.footNote}>
          <LineIcon name="info" size={16} />
          <span>{t('web_admin_plugins_catalogue_note', { p1: ver })}</span>
        </p>
      </Panel>
      {actions.dialogs}
    </DashPage>
  )
}
