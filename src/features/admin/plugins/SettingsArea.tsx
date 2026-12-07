// The Settings panel of a plugin's page in every state (board PL-Settings-states): its own settings page in the sealed frame (while it loads, grey rows), "no settings page", waiting for a restart, failed to load, not for this server, disabled, and a page we cannot draw; "Advanced: raw settings" (the saved settings as JSON, with a warning) and "Open in the server's dashboard" under it.
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { nav } from '../../../app/nav'
import { useApi } from '../../../api/session'
import { useConfigurationPages } from '../api/plugins'
import { rawRequest, updatePluginConfiguration } from '../api/raw'
import { describeAdminError } from '../api/useAdminMutation'
import { useQuery } from '@tanstack/react-query'
import { adminKey } from '../api/keys'
import { BlockLoading } from '../overview/BlockStates'
import { RestartDialog } from '../shell/PowerDialogs'
import { useRestartServer } from '../api/serverActions'
import { AdminButton } from '../ui/AdminButton'
import { EmptyState } from '../ui/EmptyState'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { Panel } from '../ui/Panel'
import { PluginSettingsFrame, type FrameStatus } from './PluginSettingsFrame'
import styles from './Plugins.module.css'
import { newestCompatible, pluginState, type PluginEntry } from './pluginsModel'
import { settingsPageOf } from './settingsPage'

export function SettingsArea({ entry, serverVersion, actions }: { entry: PluginEntry; serverVersion: string | null; actions: { install: (e: PluginEntry, v: NonNullable<PluginEntry['update']>) => void; disable: (e: PluginEntry) => void; enable: (e: PluginEntry) => void; uninstall: (e: PluginEntry) => void } }) {
  const { t } = useTranslation()
  const api = useApi()
  const pages = useConfigurationPages()
  const restart = useRestartServer()
  const [status, setStatus] = useState<FrameStatus>({ state: 'loading' })
  const [raw, setRaw] = useState(false)
  const [frameKey, setFrameKey] = useState(0)
  const [restarting, setRestarting] = useState(false)
  const state = pluginState(entry)
  const page = settingsPageOf(pages.data, entry.id)
  const dashboard = page ? `${api.basePath}/web/#/configurationpage?name=${encodeURIComponent(page)}` : `${api.basePath}/web/#/dashboard/plugins`
  const foot = (
    <div className={styles.settingsFoot}>
      <button type="button" className={styles.disclosure} aria-expanded={raw} onClick={() => setRaw((r) => !r)} data-admin-raw-toggle>
        <svg viewBox="0 0 24 24" aria-hidden="true" data-open={raw || undefined}>
          <path d="M10 6l6 6-6 6" />
        </svg>
        {t('web_admin_plugins_raw')}
      </button>
      <a href={dashboard} target="_blank" rel="noopener noreferrer" className={styles.inlineLink} data-admin-open-dashboard>
        {t('web_admin_plugins_open_dashboard')} <LineIcon name="external" size={14} />
      </a>
    </div>
  )
  const rawEditor = raw && <RawSettings pluginId={entry.id} onSaved={() => setFrameKey((k) => k + 1)} />

  let body
  if (state === 'restart') {
    body = (
      <EmptyState
        icon="clock"
        title={t('web_admin_plugins_after_restart_title')}
        hint={t('web_admin_plugins_after_restart', { p1: entry.name })}
        action={
          <AdminButton kind="primary" onClick={() => setRestarting(true)}>
            {t('web_admin_shell_restart_now')}
          </AdminButton>
        }
      />
    )
  } else if (state === 'failed') {
    const upd = entry.update
    body = (
      <EmptyState
        icon="error"
        title={t('web_admin_plugins_failed_title', { p1: entry.name })}
        hint={t('web_admin_plugins_failed_body')}
        action={
          <span className={styles.emptyActions}>
            {upd && (
              <AdminButton kind="primary" onClick={() => actions.install(entry, upd)}>
                {t('web_admin_plugins_update_to', { p1: upd.version })}
              </AdminButton>
            )}
            <AdminButton kind="text" onClick={() => actions.disable(entry)}>
              {t('web_admin_plugins_disable')}
            </AdminButton>
            {!entry.builtIn && (
              <AdminButton kind="textDanger" onClick={() => actions.uninstall(entry)}>
                {t('web_admin_plugins_uninstall')}
              </AdminButton>
            )}
            <Link className={styles.inlineLink} to={nav.admin.logs()} data-focusable>
              {t('web_admin_plugins_show_error_log')}
            </Link>
          </span>
        }
      />
    )
  } else if (state === 'notSupported') {
    const fits = newestCompatible(entry.pkg ?? undefined, serverVersion)
    body = (
      <EmptyState
        icon="blocked"
        title={t('web_admin_plugins_not_supported_title', { p1: entry.name, p2: entry.installed?.Version ?? '' })}
        hint={fits ? t('web_admin_plugins_not_supported_fix', { p1: fits.version }) : t('web_admin_plugins_not_supported_none')}
        action={
          <span className={styles.emptyActions}>
            {fits && (
              <AdminButton kind="primary" onClick={() => actions.install(entry, fits)}>
                {t('web_admin_plugins_install_version', { p1: fits.version })}
              </AdminButton>
            )}
            {!entry.builtIn && (
              <AdminButton kind="textDanger" onClick={() => actions.uninstall(entry)}>
                {t('web_admin_plugins_uninstall')}
              </AdminButton>
            )}
          </span>
        }
      />
    )
  } else if (state === 'disabled') {
    body = (
      <EmptyState
        icon="blocked"
        title={t('web_admin_plugins_disabled_title')}
        hint={t('web_admin_plugins_disabled_body')}
        action={
          <AdminButton kind="primary" onClick={() => actions.enable(entry)}>
            {t('web_admin_plugins_enable')}
          </AdminButton>
        }
      />
    )
  } else if (!pages.data) {
    body = <BlockLoading rows={3} />
  } else if (!page) {
    body = (
      <>
        <EmptyState icon="empty" title={t('web_admin_plugins_no_page_title')} hint={t('web_admin_plugins_no_page_body')} />
        {foot}
        {rawEditor ?? <RawSettings pluginId={entry.id} onSaved={() => undefined} />}
      </>
    )
    return (
      <Panel name="plugin-settings" title={t('web_admin_plugins_settings')}>
        {body}
      </Panel>
    )
  } else {
    body = (
      <>
        <p className={styles.sealed}>
          <LineIcon name="display" size={16} />
          {t('web_admin_plugins_sealed')}
        </p>
        {status.state === 'failed' ? (
          <EmptyState
            icon="info"
            title={t('web_admin_plugins_cannot_draw_title')}
            hint={t(status.message === 'navigated' ? 'web_admin_plugins_left_frame' : 'web_admin_plugins_cannot_draw', { p1: entry.name })}
            action={
              <a href={dashboard} target="_blank" rel="noopener noreferrer" className={styles.primaryLink}>
                {t('web_admin_plugins_open_dashboard')} <LineIcon name="external" size={14} />
              </a>
            }
          />
        ) : (
          <>
            {status.state === 'loading' && (
              <div className={styles.frameLoading} role="status">
                <BlockLoading rows={3} />
                <span className={styles.muted}>{t('web_admin_plugins_loading_page')}</span>
              </div>
            )}
            <div className={status.state === 'loading' ? styles.frameHidden : undefined}>
              <PluginSettingsFrame key={`${entry.id}:${page}:${frameKey}`} pluginId={entry.id} pluginName={entry.name} page={page} onStatus={setStatus} />
            </div>
          </>
        )}
      </>
    )
  }
  return (
    <Panel name="plugin-settings" title={t('web_admin_plugins_settings')} end={state === 'active' && page ? <span className={styles.muted}>{t('web_admin_plugins_saved_by_plugin')}</span> : undefined}>
      {body}
      {(state === 'active' || state === 'failed') && foot}
      {rawEditor}
      <RestartDialog
        open={restarting}
        onCancel={() => setRestarting(false)}
        onConfirm={() => {
          setRestarting(false)
          restart.mutate()
        }}
      />
    </Panel>
  )
}

/** The plugin's saved settings as JSON (PL-Settings-states "raw settings"): checked as you type, saved whole; the server checks nothing. */
function RawSettings({ pluginId, onSaved }: { pluginId: string; onSaved: () => void }) {
  const { t } = useTranslation()
  const api = useApi()
  const qc = useQueryClient()
  const key = adminKey('plugins', 'config', pluginId)
  const config = useQuery({ queryKey: key, queryFn: async () => (await rawRequest<unknown>(api, { method: 'GET', url: `/Plugins/${pluginId}/Configuration` })).data })
  const [text, setText] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const shown = text ?? (config.data !== undefined ? JSON.stringify(config.data, null, 2) : '')
  let parsed: unknown = null
  let bad: string | null = null
  try {
    parsed = JSON.parse(shown || 'null')
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) bad = t('web_admin_plugins_raw_object')
  } catch (e) {
    bad = (e as Error).message
  }
  if (config.isError) return <p className={styles.muted}>{t('web_admin_plugins_raw_none')}</p>
  if (config.data === undefined) return <BlockLoading rows={2} />
  return (
    <div className={styles.raw} data-admin-raw-settings>
      <p className={styles.warnLine}>
        <LineIcon name="warn" size={16} />
        {t('web_admin_plugins_raw_warn')}
      </p>
      <textarea className={styles.rawText} value={shown} onChange={(e) => setText(e.target.value)} spellCheck={false} dir="ltr" rows={Math.min(16, Math.max(5, shown.split('\n').length))} aria-label={t('web_admin_plugins_raw')} aria-invalid={!!bad || undefined} />
      <div className={styles.rawFoot}>
        <span className={`${styles.rawStatus} ${bad ? styles.rawBad : styles.muted}`} role="status">
          {bad ? t('web_admin_plugins_raw_bad', { p1: bad }) : t('web_admin_plugins_raw_valid')}
        </span>
        <AdminButton kind="text" disabled={text == null || saving} onClick={() => setText(null)}>
          {t('web_admin_kit_discard')}
        </AdminButton>
        <AdminButton
          kind="primary"
          disabled={text == null || !!bad}
          loading={saving}
          onClick={async () => {
            setSaving(true)
            try {
              await updatePluginConfiguration(api, pluginId, parsed as object)
              await qc.invalidateQueries({ queryKey: key })
              setText(null)
              onSaved()
              notice(t('web_admin_plugins_raw_saved'))
            } catch (e) {
              notice(describeAdminError(e), { kind: 'error' })
            } finally {
              setSaving(false)
            }
          }}
          data-admin-raw-save
        >
          {t('web_admin_plugins_raw_save')}
        </AdminButton>
      </div>
    </div>
  )
}
