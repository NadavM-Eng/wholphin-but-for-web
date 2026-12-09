// The Restart and Shut down dialogs (board S-Overview-Users): Restart says why it is needed, lists who stops watching what and which running tasks start again later, and how long it takes; Shut down names who is playing and says that this panel cannot start the server again.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { usePlugins, useNowPlaying, useScheduledTasks, useSystemInfo } from '../api/queries'
import { useAdminLiveStore } from '../api/liveStore'
import { streamTitle } from '../overview/dashModel'
import { runningTasks } from '../overview/overviewModel'
import { AdminConfirm } from '../ui/AdminConfirm'
import { Avatar } from '../ui/Avatar'
import { LineIcon } from '../ui/LineIcon'
import styles from './PowerDialogs.module.css'
import { restartReasons } from './restartReasons'

/** Names joined as a sentence: "Sam", "Sam and Dana", "Sam, Dana and Jo". */
/** "Sam, Dana and Jo" in the interface language (Hebrew attaches its "and" to the last name). */
export function nameList(names: readonly string[], lang: string): string {
  return new Intl.ListFormat(lang, { style: 'long', type: 'conjunction' }).format(names)
}

function useWhatStops() {
  const { t } = useTranslation()
  const playing = useNowPlaying()
  const tasks = useScheduledTasks()
  return useMemo(() => {
    const streams = (playing.data ?? []).map((r) => ({ key: r.sessionId, id: r.userId ?? r.sessionId, who: r.userName ?? t('web_admin_overview_unknown_user'), what: streamTitle(r, t).title }))
    const running = runningTasks(tasks.data).filter((x) => !x.cancelling)
    return { streams, running }
  }, [playing.data, tasks.data, t])
}

export function RestartDialog({ open, onCancel, onConfirm }: { open: boolean; onCancel: () => void; onConfirm: () => void }) {
  const { t } = useTranslation()
  const info = useSystemInfo()
  const plugins = usePlugins()
  const messageSeen = useAdminLiveStore((s) => s.restartRequired)
  const { streams, running } = useWhatStops()
  const reasons = restartReasons(info.data, plugins.data, messageSeen).map((r) => t(r.key, { p1: r.p1 ? `⁨${r.p1}⁩` : '', p2: r.p2 ?? '' }).trim())
  return (
    <AdminConfirm
      // a restart stops every stream: red, as the Server page's strip and Shut down are (audit F26)
      tone="danger"
      open={open}
      title={t('web_admin_api_restart_confirm_title')}
      cancelLabel={t('web_admin_api_cancel')}
      confirmLabel={t('web_admin_shell_restart_now')}
      onCancel={onCancel}
      onConfirm={onConfirm}
      marker="admin-restart-dialog"
    >
      {reasons.length > 0 && (
        <p className={styles.text} dir="auto">
          {t('web_admin_shell_restart_why_line', { p1: reasons.join(' · ') })}
        </p>
      )}
      {(streams.length > 0 || running.length > 0) && (
        <ul className={styles.stops} aria-label={t('web_admin_shell_restart_stops')}>
          {streams.map((s) => (
            <li key={s.key} className={styles.stop} data-admin-stops="stream">
              <Avatar name={s.who} id={s.id} size={28} />
              <span className={styles.who} dir="auto">
                {s.who}
              </span>
              <span className={styles.what} dir="auto">
                {t('web_admin_shell_restart_stream_stops', { p1: s.what })}
              </span>
            </li>
          ))}
          {running.map((task) => (
            <li key={task.id} className={styles.stop} data-admin-stops="task">
              <span className={styles.taskIcon} aria-hidden="true">
                <LineIcon name="refresh" size={18} />
              </span>
              <span className={styles.who} dir="auto">
                {task.name}
              </span>
              <span className={styles.what}>{task.percent != null ? t('web_admin_shell_restart_task_later_pct', { p1: Math.round(task.percent) }) : t('web_admin_shell_restart_task_later')}</span>
            </li>
          ))}
        </ul>
      )}
      <p className={styles.text}>{t('web_admin_shell_restart_takes')}</p>
    </AdminConfirm>
  )
}

export function ShutdownDialog({ open, onCancel, onConfirm }: { open: boolean; onCancel: () => void; onConfirm: () => void }) {
  const { t, i18n } = useTranslation()
  const { streams } = useWhatStops()
  const people = [...new Set(streams.map((s) => s.who))]
  const playing = people.length > 0 ? `${t('web_admin_shell_shutdown_playing', { count: people.length, p1: nameList(people, i18n.language) })} ` : ''
  return (
    <AdminConfirm
      open={open}
      tone="danger"
      title={t('web_admin_shell_qa_shutdown_title')}
      body={`${playing}${t('web_admin_shell_shutdown_stays_off')}`}
      cancelLabel={t('web_admin_api_cancel')}
      confirmLabel={t('web_admin_shell_qa_shutdown_confirm')}
      onCancel={onCancel}
      onConfirm={onConfirm}
      marker="admin-shutdown-dialog"
    />
  )
}
