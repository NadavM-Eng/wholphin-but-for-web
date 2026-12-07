// The restart line at the end of every admin top bar (components sheet K-Popups): "Restart needed · what changed +N" with the Restart button (all reasons in a tooltip and in the confirmation), then "Restarting… 0:12", "The server is back" for 5 s, "has not come back after 2 minutes · Try again", or "The server is shut down". Restart asks first; nothing restarts by itself.
import { useIsMutating } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useShallow } from 'zustand/react/shallow'
import { dispatchPower, useAdminLiveStore } from '../api/liveStore'
import { usePlugins, useSystemInfo } from '../api/queries'
import { POWER_MUTATION_KEY, useRestartServer } from '../api/serverActions'
import { AdminButton } from '../ui/AdminButton'
import { LineIcon } from '../ui/LineIcon'
import { RestartDialog } from './PowerDialogs'
import styles from './RestartBanner.module.css'
import { elapsed, RESTART_BACK_MS, restartLine } from './restartLine'
import { restartReasons, shortRestartReason } from './restartReasons'

/** `inline` is kept for the callers; the line is always the top bar's one line now. */
export function RestartBanner(_props: { inline?: boolean }) {
  const { t } = useTranslation()
  const info = useSystemInfo()
  const plugins = usePlugins()
  const messageSeen = useAdminLiveStore((s) => s.restartRequired)
  const power = useAdminLiveStore(useShallow((s) => ({ serverState: s.serverState, serverStateAt: s.serverStateAt, serverDownAt: s.serverDownAt, backAt: s.backAt })))
  const restart = useRestartServer()
  const powerBusy = useIsMutating({ mutationKey: POWER_MUTATION_KEY }) > 0
  const [confirming, setConfirming] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  // The server counts as back only on a real signal (see `reducePower`): a failed system-info request after the state was
  // set, then a later successful one (the socket reopening is handled by the socket itself).
  const failedAt = info.isError ? info.errorUpdatedAt : 0
  const answeredAt = info.dataUpdatedAt
  useEffect(() => {
    if (power.serverState === 'running') return
    if (failedAt > 0) dispatchPower({ type: 'infoFailed', at: failedAt })
  }, [power.serverState, failedAt])
  useEffect(() => {
    if (power.serverState === 'running' || !info.isSuccess) return
    dispatchPower({ type: 'infoOk', at: answeredAt })
  }, [power.serverState, info.isSuccess, answeredAt])

  const reasons = restartReasons(info.data, plugins.data, messageSeen)
  const line = restartLine(power, reasons.length > 0, now)
  // the clock of "Restarting… 0:12", "has not come back" and the 5 s "back" line
  const ticking = power.serverState !== 'running' || (power.backAt != null && now - power.backAt < RESTART_BACK_MS + 1000)
  useEffect(() => {
    if (!ticking) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [ticking])
  if (!line) return null

  const reasonText = reasons.map((r) => t(r.key, { p1: r.p1 ? `⁨${r.p1}⁩` : '', p2: r.p2 ?? '' }).trim())
  // the top bar keeps to a few words (owner, 2026-12-04: one line at 1920); every reason is in the tooltip and the confirmation
  const short = shortRestartReason(reasons)
  const shortText = short ? t(short.key, { count: short.count }) : ''

  let body: ReactNode
  if (line.kind === 'needed') {
    body = (
      <>
        <span className={styles.state} data-tone="warn">
          <LineIcon name="warn" size={18} />
          <span className={styles.stateText}>{t('web_admin_shell_restart_title')}</span>
        </span>
        <span className={styles.detail}>
          {' · '}
          {reasons.length > 1 ? (
            <>
              {shortText}{' '}
              <span className={styles.more} tabIndex={0} data-tip={reasonText.join('\n')} data-tip-tap data-admin-restart-more>
                {t('web_admin_shell_reason_more', { p1: reasons.length - 1 })}
              </span>
            </>
          ) : (
            <span data-tip={reasonText.join(' · ')} data-tip-when="overflow">
              {shortText}
            </span>
          )}
        </span>
        <AdminButton kind="primary" onClick={() => setConfirming(true)} disabled={powerBusy} loading={powerBusy} className={styles.action} data-admin-restart-button>
          {t('web_admin_api_restart')}
        </AdminButton>
      </>
    )
  } else if (line.kind === 'restarting' || line.kind === 'shuttingDown') {
    body = (
      <>
        <span className={styles.state} data-tone="warn">
          <span className={styles.spin} aria-hidden="true" />
          <span className={styles.stateText}>{t(line.kind === 'restarting' ? 'web_admin_shell_line_restarting' : 'web_admin_shell_line_shutting_down')}</span>
        </span>
        {line.kind === 'restarting' && <span className={styles.detail}>{t('web_admin_shell_line_restarting_detail', { p1: elapsed(line.seconds) })}</span>}
      </>
    )
  } else if (line.kind === 'back') {
    body = (
      <span className={styles.state} data-tone="ok">
        <LineIcon name="ok" size={18} />
        <span className={styles.stateText}>{t('web_admin_shell_line_back')}</span>
      </span>
    )
  } else if (line.kind === 'slow') {
    body = (
      <>
        <span className={styles.state} data-tone="error">
          <LineIcon name="error" size={18} />
          <span className={styles.stateText}>{t('web_admin_shell_line_slow')}</span>
        </span>
        <AdminButton kind="text" onClick={() => void info.refetch()} data-admin-restart-retry>
          {t('web_admin_shell_line_try_again')}
        </AdminButton>
      </>
    )
  } else {
    body = (
      <>
        <span className={styles.state} data-tone="quiet">
          <LineIcon name="block" size={18} />
          <span className={styles.stateText}>{t('web_admin_shell_line_down')}</span>
        </span>
        <span className={styles.detail}>{t('web_admin_shell_line_down_detail')}</span>
      </>
    )
  }

  return (
    <div className={styles.line} role="status" data-admin-restart-banner data-state={line.kind}>
      {/* the old marker the tests use for the words of the line */}
      <span className={styles.words} data-admin-restart-reason>
        {body}
      </span>
      <RestartDialog
        open={confirming}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false)
          restart.mutate()
        }}
      />
    </div>
  )
}
