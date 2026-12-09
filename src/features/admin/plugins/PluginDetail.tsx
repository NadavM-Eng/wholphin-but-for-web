// One plugin's page (board PL-Plugin), installed or only in the catalogue: its picture, name and state with Disable or Enable (or Install); the update offer; the settings area; every version with what is new (Newest, Installed, For older servers, Update to this, Install this version); what it is (version, owner, repository, settings file); and Uninstall.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { nav } from '../../../app/nav'
import { usePluginList } from '../api/plugins'
import { BlockEmpty, BlockLoading } from '../overview/BlockStates'
import { AdminButton } from '../ui/AdminButton'
import { Badge } from '../ui/Badge'
import { DangerStrip } from '../ui/DangerStrip'
import { FormRow, RowValue } from '../ui/FormRow'
import { LineIcon } from '../ui/LineIcon'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelColumns } from '../ui/Panel'
import { PluginIcon } from './PluginIcon'
import styles from './Plugins.module.css'
import { compareVersions, majorMinor, newestCompatible, pluginState, versionsFor } from './pluginsModel'
import { SettingsArea } from './SettingsArea'
import { StateBadge } from './StateBadge'
import { usePluginActions } from './usePluginActions'

/** A changelog's lines: "- x" and "* x" become bullets, "### Heading" a heading, the rest text. */
function Changelog({ text }: { text: string }) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const out: React.ReactNode[] = []
  let items: string[] = []
  const flush = () => {
    if (items.length) out.push(<ul key={`u${out.length}`}>{items.map((x, i) => <li key={i}>{x}</li>)}</ul>)
    items = []
  }
  for (const l of lines) {
    if (/^[-*]\s+/.test(l)) items.push(l.replace(/^[-*]\s+/, ''))
    else {
      flush()
      out.push(/^#+\s*/.test(l) ? <strong key={out.length}>{l.replace(/^#+\s*/, '')}</strong> : <p key={out.length}>{l}</p>)
    }
  }
  flush()
  return <div className={styles.changelog}>{out}</div>
}

export function PluginDetail({ id }: { id: string }) {
  const { t, i18n } = useTranslation()
  const { list, serverVersion } = usePluginList()
  const actions = usePluginActions()
  const [open, setOpen] = useState<string | null>(null)
  const entry = list?.find((e) => e.id === id.replace(/-/g, '').toLowerCase())
  const parent = { label: t('web_admin_shell_subject_plugins'), to: nav.admin.plugins() }
  if (!list) {
    return (
      <DashPage name="plugin">
        <PageBar title="…" parent={parent} />
        <BlockLoading />
      </DashPage>
    )
  }
  if (!entry) {
    return (
      <DashPage name="plugin">
        <PageBar title={t('web_admin_plugins_not_found')} parent={parent} />
        <BlockEmpty text={t('web_admin_plugins_not_found_body')} icon="search" />
      </DashPage>
    )
  }

  const state = pluginState(entry)
  const versions = versionsFor(entry.pkg ?? undefined, serverVersion)
  const newest = newestCompatible(entry.pkg ?? undefined, serverVersion)
  const older = versions.filter((v) => !v.compatible).length
  const date = new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric', year: 'numeric' })
  const repo = entry.pkg?.versions?.find((v) => v.version === entry.installed?.Version)?.repositoryName ?? entry.pkg?.versions?.[0]?.repositoryName
  const isInstalled = !!entry.installed

  return (
    <DashPage name="plugin">
      <PageBar
        title={
          <span className={styles.titleRow}>
            {/* 28px keeps the bar at every other page's 40px title row (audit F17) */}
            <PluginIcon id={entry.id} name={entry.name} image={entry.pkg?.imageUrl} size={28} />
            <bdi dir="auto">{entry.name}</bdi>
            {isInstalled && <StateBadge state={state} />}
          </span>
        }
        parent={parent}
        end={
          isInstalled ? (
            state === 'disabled' ? (
              <AdminButton kind="text" onClick={() => actions.enable(entry)} data-admin-action="enable-plugin">
                {t('web_admin_plugins_enable')}
              </AdminButton>
            ) : (
              state !== 'restart' && (
                <AdminButton kind="text" onClick={() => actions.disable(entry)} data-admin-action="disable-plugin">
                  {t('web_admin_plugins_disable')}
                </AdminButton>
              )
            )
          ) : (
            newest && (
              <AdminButton kind="primary" onClick={() => actions.install(entry, newest)} data-admin-action="install-plugin">
                {t('web_admin_plugins_install')}
              </AdminButton>
            )
          )
        }
      />
      {entry.update && state !== 'restart' && (
        <div className={styles.infoBanner} role="note" data-admin-plugin-update-banner>
          <LineIcon name="info" size={20} />
          <span>
            <strong>{t('web_admin_plugins_update_title', { p1: entry.update.version })}</strong> {t('web_admin_plugins_update_body', { p1: entry.installed?.Version ?? '' })}
          </span>
          <AdminButton kind="primary" onClick={() => actions.install(entry, entry.update!)} data-admin-action="update-plugin">
            {t('web_admin_plugins_update_to', { p1: entry.update.version })}
          </AdminButton>
        </div>
      )}
      <PanelColumns
        start={
          <>
            {isInstalled && <SettingsArea entry={entry} serverVersion={serverVersion} actions={actions} />}
            <Panel name="versions" id="versions" title={t('web_admin_plugins_versions')} end={<span className={styles.muted}>{t('web_admin_plugins_version_count', { count: versions.length - older, p1: older })}</span>}>
              {versions.length === 0 ? (
                <BlockEmpty text={t('web_admin_plugins_no_versions')} />
              ) : (
                <ul className={styles.versions}>
                  {versions.map((v) => {
                    const mine = v.version === entry.installed?.Version
                    const cmp = entry.installed ? compareVersions(v.version, entry.installed.Version) : 1
                    const expanded = open === v.version || (open == null && v === versions[0])
                    return (
                      <li key={v.version} className={styles.versionRow} data-admin-version={v.version}>
                        <div className={styles.versionHead}>
                          <button type="button" className={styles.disclosure} aria-expanded={expanded} onClick={() => setOpen(expanded ? '' : (v.version ?? ''))}>
                            <svg viewBox="0 0 24 24" aria-hidden="true" data-open={expanded || undefined}>
                              <path d="M10 6l6 6-6 6" />
                            </svg>
                            <span className={styles.versionNo}>{v.version}</span>
                          </button>
                          <span className={styles.muted}>{t('web_admin_plugins_or_newer', { p1: majorMinor(v.targetAbi) })}</span>
                          <span className={styles.muted}>{v.timestamp ? date.format(Date.parse(v.timestamp)) : ''}</span>
                          <span className={styles.versionEnd}>
                            {v === newest && !mine && <Badge tone="pri">{t('web_admin_plugins_newest')}</Badge>}
                            {mine ? (
                              <Badge tone="ok">{t('web_admin_plugins_installed_badge')}</Badge>
                            ) : !v.compatible ? (
                              <Badge>{t('web_admin_plugins_for_older')}</Badge>
                            ) : (
                              <button type="button" className={styles.updateLink} onClick={() => actions.install(entry, v)} data-admin-version-install={v.version}>
                                {cmp > 0 && isInstalled ? t('web_admin_plugins_update_to_this') : t('web_admin_plugins_install_this')}
                              </button>
                            )}
                          </span>
                        </div>
                        {expanded && v.changelog && (
                          <div className={styles.versionBody}>
                            <strong>{t('web_admin_plugins_whats_new')}</strong>
                            <Changelog text={v.changelog} />
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </Panel>
          </>
        }
        end={
          <Panel name="about" title={t('web_admin_plugins_about')}>
            <div>
              <FormRow label={t('web_admin_plugins_version')}>
                <RowValue>{entry.installed?.Version ?? newest?.version ?? '–'}</RowValue>
              </FormRow>
              <FormRow label={t('web_admin_plugins_by_label')}>
                <RowValue>{entry.owner ?? '–'}</RowValue>
              </FormRow>
              {repo && (
                <FormRow label={t('web_admin_plugins_from')}>
                  <RowValue>{repo}</RowValue>
                </FormRow>
              )}
              {entry.installed?.ConfigurationFileName && (
                <FormRow label={t('web_admin_plugins_file')}>
                  <code className={styles.monoCell} dir="ltr">
                    {entry.installed.ConfigurationFileName}
                  </code>
                </FormRow>
              )}
              {(entry.pkg?.overview || entry.description) && <p className={styles.aboutText}>{entry.pkg?.overview || entry.description}</p>}
            </div>
          </Panel>
        }
      />
      {isInstalled && !entry.builtIn && (
        <DangerStrip name="uninstall-plugin" title={t('web_admin_plugins_uninstall_strip', { p1: entry.name })} body={t('web_admin_plugins_uninstall_body')} action={t('web_admin_plugins_uninstall')} onAction={() => actions.uninstall(entry)} />
      )}
      {actions.dialogs}
    </DashPage>
  )
}
