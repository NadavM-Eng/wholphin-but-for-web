// The plugin actions' dialogs (board S-Plugins), shared by the Installed, Catalogue and plugin pages: install from the official repository, from a third-party one (a tick first), an older version (a warning), the download in progress and "installed: restart now or later", disable, and uninstall (with "restart the server now").
import type { VersionInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { adminKeys } from '../api/keys'
import { useCancelInstall, useInstallPlugin, useSetPluginEnabled, useUninstallPlugin } from '../api/plugins'
import { useNowPlaying, usePlugins } from '../api/queries'
import { useRestartServer } from '../api/serverActions'
import { AdminButton } from '../ui/AdminButton'
import { AdminConfirm } from '../ui/AdminConfirm'
import { AdminDialog } from '../ui/AdminDialog'
import { CheckBox } from '../ui/CheckBox'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { normaliseId } from '../overview/statsModel'
import { PluginIcon } from './PluginIcon'
import styles from './Plugins.module.css'
import { compareVersions, isThirdParty, majorMinor, type PluginEntry } from './pluginsModel'

type Pending =
  | { kind: 'install'; entry: PluginEntry; version: VersionInfo }
  | { kind: 'installing'; entry: PluginEntry; version: VersionInfo }
  | { kind: 'disable'; entry: PluginEntry }
  | { kind: 'uninstall'; entry: PluginEntry }
  | null

export function usePluginActions(): { install: (entry: PluginEntry, version: VersionInfo) => void; disable: (entry: PluginEntry) => void; enable: (entry: PluginEntry) => void; uninstall: (entry: PluginEntry) => void; dialogs: ReactNode } {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const plugins = usePlugins()
  const playing = useNowPlaying()
  const installM = useInstallPlugin()
  const cancel = useCancelInstall()
  const enabled = useSetPluginEnabled()
  const uninstallM = useUninstallPlugin()
  const restart = useRestartServer()
  const [pending, setPending] = useState<Pending>(null)
  const [trust, setTrust] = useState(false)
  const [restartNow, setRestartNow] = useState(false)

  // while a download runs, look at the installed list every two seconds (no setState here: the dialog is derived)
  const installingId = pending?.kind === 'installing' ? pending.entry.id : null
  useEffect(() => {
    if (!installingId) return
    const timer = window.setInterval(() => void qc.invalidateQueries({ queryKey: adminKeys.plugins() }), 2000)
    return () => window.clearInterval(timer)
  }, [installingId, qc])
  const arrived =
    pending?.kind === 'installing' &&
    !installM.isPending &&
    (plugins.data ?? []).some((p) => normaliseId(p.Id) === pending.entry.id && (p.Version === pending.version.version || p.Status === 'Restart'))

  const close = () => setPending(null)
  const people = new Set((playing.data ?? []).map((r) => r.userName ?? r.sessionId)).size

  let dialogs: ReactNode = null
  if (pending?.kind === 'install') {
    const { entry, version } = pending
    const third = isThirdParty(version.repositoryUrl)
    const older = entry.installed?.Version != null && compareVersions(version.version, entry.installed.Version) < 0
    const line = t('web_admin_plugins_install_line', { p1: entry.owner ?? '?', p2: version.repositoryName ?? '', p3: majorMinor(version.targetAbi) })
    const go = () => {
      setPending({ kind: 'installing', entry, version })
      installM.mutate({ name: entry.pkg?.name ?? entry.name, guid: entry.id, version: version.version ?? '', repositoryUrl: version.repositoryUrl }, { onError: close })
    }
    dialogs = (
      <AdminDialog
        open
        onClose={close}
        title={t(third ? 'web_admin_plugins_install_third_title' : older ? 'web_admin_plugins_install_older_title' : 'web_admin_plugins_install_title', { p1: entry.name, p2: version.version })}
        icon={third || older ? 'warn' : undefined}
        marker="admin-plugin-install"
        buttons={
          <>
            <AdminButton kind="text" onClick={close}>
              {t('web_admin_api_cancel')}
            </AdminButton>
            <AdminButton kind={third ? 'danger' : 'primary'} disabled={third && !trust} onClick={go} data-admin-plugin-install-go>
              {t(third ? 'web_admin_plugins_install_anyway' : older ? 'web_admin_plugins_install_version' : 'web_admin_plugins_install', { p1: version.version })}
            </AdminButton>
          </>
        }
      >
        <div className={styles.installHead}>
          <PluginIcon id={entry.id} name={entry.name} image={entry.pkg?.imageUrl} />
          <span>
            <strong>
              {entry.name} {version.version}
            </strong>
            <span className={styles.muted}>{line}</span>
          </span>
        </div>
        <p className={styles.dialogText}>
          {third
            ? t('web_admin_plugins_install_third_body')
            : older
              ? t('web_admin_plugins_install_older_body', { p1: entry.installed?.Version ?? '', p2: entry.update?.version ?? entry.installed?.Version ?? '' })
              : t('web_admin_plugins_install_body')}
        </p>
        {third && (
          <CheckBox checked={trust} onChange={setTrust} marker="trust">
            {t('web_admin_plugins_trust', { p1: version.repositoryName ?? '' })}
          </CheckBox>
        )}
      </AdminDialog>
    )
  } else if (pending?.kind === 'installing' && !arrived) {
    const host = (() => {
      try {
        return new URL(pending.version.sourceUrl ?? '').host
      } catch {
        return ''
      }
    })()
    dialogs = (
      <AdminDialog
        open
        onClose={close}
        title={t('web_admin_plugins_installing', { p1: pending.entry.name })}
        busy
        marker="admin-plugin-installing"
        buttons={
          <AdminButton
            kind="text"
            onClick={() =>
              cancel.mutate(pending.entry.id, {
                onSuccess: () => {
                  close()
                  notice(t('web_admin_plugins_install_cancelled'), { kind: 'info' })
                },
              })
            }
          >
            {t('web_admin_plugins_cancel_install')}
          </AdminButton>
        }
      >
        <p className={styles.installing} role="status">
          <span className={styles.spin} aria-hidden="true" />
          {host ? t('web_admin_plugins_downloading_from', { p1: host }) : t('web_admin_plugins_downloading')}
        </p>
        <span className={styles.indeterminate} aria-hidden="true" />
      </AdminDialog>
    )
  } else if (pending?.kind === 'installing' && arrived) {
    dialogs = (
      <AdminDialog
        open
        onClose={close}
        title={t('web_admin_plugins_installed_title', { p1: pending.entry.name })}
        icon="info"
        marker="admin-plugin-installed"
        buttons={
          <>
            <AdminButton kind="text" onClick={close}>
              {t('web_admin_plugins_later')}
            </AdminButton>
            <AdminButton
              kind="primary"
              onClick={() => {
                close()
                restart.mutate()
              }}
              data-admin-plugin-restart-now
            >
              {t('web_admin_shell_restart_now')}
            </AdminButton>
          </>
        }
      >
        <p className={styles.dialogText}>{people > 0 ? t('web_admin_plugins_installed_body_playing', { count: people }) : t('web_admin_plugins_installed_body')}</p>
        <p className={styles.note}>
          <LineIcon name="info" size={16} />
          {t('web_admin_plugins_restart_later')}
        </p>
      </AdminDialog>
    )
  } else if (pending?.kind === 'disable') {
    const e = pending.entry
    dialogs = (
      <AdminConfirm
        open
        title={t('web_admin_plugins_disable_title', { p1: e.name })}
        body={t('web_admin_plugins_disable_body')}
        cancelLabel={t('web_admin_api_cancel')}
        confirmLabel={t('web_admin_plugins_disable')}
        busy={enabled.isPending}
        onCancel={close}
        onConfirm={() => enabled.mutate({ id: e.id, version: e.installed?.Version ?? '', enabled: false }, { onSuccess: () => (close(), notice(t('web_admin_plugins_disabled_note', { p1: e.name }))) })}
        marker="admin-plugin-disable"
      />
    )
  } else if (pending?.kind === 'uninstall') {
    const e = pending.entry
    dialogs = (
      <AdminConfirm
        open
        tone="danger"
        title={t('web_admin_plugins_uninstall_title', { p1: e.name })}
        body={t('web_admin_plugins_uninstall_body')}
        cancelLabel={t('web_admin_api_cancel')}
        confirmLabel={t('web_admin_plugins_uninstall')}
        busy={uninstallM.isPending}
        onCancel={close}
        onConfirm={() =>
          uninstallM.mutate(
            { id: e.id, version: e.installed?.Version ?? '' },
            {
              onSuccess: () => {
                close()
                notice(t('web_admin_plugins_uninstalled', { p1: e.name }))
                if (restartNow) restart.mutate()
              },
            },
          )
        }
        marker="admin-plugin-uninstall"
      >
        <CheckBox checked={restartNow} onChange={setRestartNow} marker="restart-now">
          {t('web_admin_plugins_restart_now_check')}
        </CheckBox>
      </AdminConfirm>
    )
  }

  return {
    install: (entry, version) => {
      setTrust(false)
      setPending({ kind: 'install', entry, version })
    },
    disable: (entry) => setPending({ kind: 'disable', entry }),
    enable: (entry) => enabled.mutate({ id: entry.id, version: entry.installed?.Version ?? '', enabled: true }, { onSuccess: () => notice(t('web_admin_plugins_enabled_note', { p1: entry.name })) }),
    uninstall: (entry) => {
      setRestartNow(false)
      setPending({ kind: 'uninstall', entry })
    },
    dialogs,
  }
}
