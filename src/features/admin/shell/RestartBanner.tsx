// The restart notice of the admin area: a line over the page, or (`inline`, the Overview's top bar) a short "Restart needed" and the button; it also says when the server is restarting or shutting down. Restart asks first; nothing restarts by itself.
import { useIsMutating } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MaterialIcon } from '../../../ui'
import { ConfirmDialog } from '../../../ui/overlays/ConfirmDialog'
import { dispatchPower, useAdminLiveStore } from '../api/liveStore'
import { usePlugins, useSystemInfo } from '../api/queries'
import { POWER_MUTATION_KEY, useRestartServer } from '../api/serverActions'
import { AdminButton } from '../ui/AdminButton'
import styles from './RestartBanner.module.css'

export function RestartBanner({ inline = false }: { inline?: boolean }) {
  const { t } = useTranslation()
  const info = useSystemInfo()
  const plugins = usePlugins()
  const messageSeen = useAdminLiveStore((s) => s.restartRequired)
  const serverState = useAdminLiveStore((s) => s.serverState)
  const restart = useRestartServer()
  const powerBusy = useIsMutating({ mutationKey: POWER_MUTATION_KEY }) > 0
  const [confirming, setConfirming] = useState(false)

  // The server counts as back only on a real signal (see `reducePower`): a failed system-info request after the state was
  // set, then a later successful one (the socket reopening is handled by the socket itself).
  const failedAt = info.isError ? info.errorUpdatedAt : 0
  const answeredAt = info.dataUpdatedAt
  useEffect(() => {
    if (serverState === 'running') return
    if (failedAt > 0) dispatchPower({ type: 'infoFailed', at: failedAt })
  }, [serverState, failedAt])
  useEffect(() => {
    if (serverState === 'running' || !info.isSuccess) return
    dispatchPower({ type: 'infoOk', at: answeredAt })
  }, [serverState, info.isSuccess, answeredAt])

  const needed =
    info.data?.HasPendingRestart === true || messageSeen || (plugins.data ?? []).some((p) => p.Status === 'Restart')
  const restarting = serverState === 'restarting'
  const shuttingDown = serverState === 'shuttingDown'
  if (!needed && !restarting && !shuttingDown) return null

  const waiting = (plugins.data ?? []).filter((p) => p.Status === 'Restart').map((p) => p.Name ?? '')
  const detail =
    waiting.length === 1 && waiting[0]
      ? t('web_admin_shell_restart_detail_plugin', { p1: `⁨${waiting[0]}⁩` })
      : t('web_admin_shell_restart_detail')

  const state = shuttingDown ? t('web_admin_api_shutting_down') : restarting ? t('web_admin_api_restarting') : null
  const button = !restarting && !shuttingDown && (
    <AdminButton kind="primary" onClick={() => setConfirming(true)} disabled={powerBusy} className={styles.action} data-admin-restart-button>
      {!inline && <MaterialIcon name="refresh" size={18} />}
      {t('web_admin_api_restart')}
    </AdminButton>
  )

  return (
    <div className={inline ? styles.inline : styles.banner} role="status" data-admin-restart-banner>
      {inline ? (
        <span className={styles.inlineText} title={state ?? detail}>
          {state ?? t('web_admin_shell_restart_title')}
        </span>
      ) : (
        <>
          <span className={styles.icon} aria-hidden="true">
            <MaterialIcon name="warning" size={22} />
          </span>
          <p className={styles.text}>
            {state ? (
              <span className={styles.title}>{state}</span>
            ) : (
              <>
                <span className={styles.title}>{t('web_admin_shell_restart_title')}</span>
                <span className={styles.detail}> · {detail}</span>
              </>
            )}
          </p>
        </>
      )}
      {button}
      <ConfirmDialog
        open={confirming}
        tone="danger"
        title={t('web_admin_api_restart_confirm_title')}
        body={t('web_admin_api_restart_confirm_body')}
        cancelLabel={t('web_admin_api_cancel')}
        confirmLabel={t('web_admin_api_restart')}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false)
          restart.mutate()
        }}
      />
    </div>
  )
}
