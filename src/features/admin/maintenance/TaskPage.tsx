// Maintenance › one scheduled task (boards M-Task, M-Trigger): its last run (start, how long, result and what the server said, a link to that day's log), what it is and when it runs next, and its triggers with Add, Edit and Remove (saved at once); Run now or Stop in the top bar.
import type { TaskTriggerInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { nav } from '../../../app/nav'
import { useSetTriggers, useTask } from '../api/maintenance'
import { useStartTask, useStopTask } from '../api/serverActions'
import { BlockError, BlockLoading } from '../overview/BlockStates'
import { useNow } from '../overview/useNow'
import { isForbiddenError } from '../shell/gate'
import { AdminButton } from '../ui/AdminButton'
import { AdminConfirm } from '../ui/AdminConfirm'
import { AdminForbidden } from '../ui/AdminForbidden'
import { Badge } from '../ui/Badge'
import { FormRow, RowValue } from '../ui/FormRow'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelColumns, PanelNote } from '../ui/Panel'
import { ProgressBar2 } from '../ui/ProgressBar2'
import devices from '../devices/Devices.module.css'
import styles from './Maintenance.module.css'
import { nextRun, taskRow, toDraft, tookText, whenText, type TriggerDraft } from './maintenanceModel'
import { TriggerDialog } from './TriggerDialog'

/** "log_20261205.log": the server's log file of the day a run started. */
const dayLog = (ms: number) => {
  const d = new Date(ms)
  return `log_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.log`
}

export default function TaskPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { taskId = '' } = useParams()
  const task = useTask(taskId)
  const start = useStartTask()
  const stop = useStopTask()
  const setTriggers = useSetTriggers(taskId)
  const now = useNow()
  const [editing, setEditing] = useState<{ index: number | null } | null>(null)
  const [removing, setRemoving] = useState<number | null>(null)
  const [stopping, setStopping] = useState(false)

  const triggerText = (d: TriggerDraft) => {
    const at = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }).format(new Date(2024, 0, 1, Math.floor(d.at), Math.round((d.at % 1) * 60)))
    const title =
      d.kind === 'DailyTrigger'
        ? t('web_admin_maint_trigger_daily', { p1: at })
        : d.kind === 'WeeklyTrigger'
          ? t('web_admin_maint_trigger_weekly', { p1: t(`web_admin_maint_day_${d.day}`), p2: at })
          : d.kind === 'IntervalTrigger'
            ? d.every < 1
              ? t('web_admin_maint_trigger_minutes', { count: Math.round(d.every * 60) })
              : t('web_admin_maint_trigger_hours', { count: d.every })
            : t('web_admin_maint_trigger_startup')
    const sub = d.kind === 'StartupTrigger' ? null : d.stopAfter ? t('web_admin_maint_stops_after', { count: d.stopAfter }) : t('web_admin_maint_no_limit')
    return { title, sub }
  }

  if (task.isError) {
    if (isForbiddenError(task.error)) return <AdminForbidden />
    return (
      <DashPage name="task">
        <PageBar title={t('web_admin_maint_tab_tasks')} parent={{ label: t('web_admin_maint_tab_tasks'), to: nav.admin.tasks() }} />
        <BlockError onRetry={() => void task.refetch()} />
      </DashPage>
    )
  }
  if (!task.data) {
    return (
      <DashPage name="task">
        <PageBar title="…" parent={{ label: t('web_admin_maint_tab_tasks'), to: nav.admin.tasks() }} />
        <BlockLoading />
      </DashPage>
    )
  }

  const info = task.data
  const row = taskRow(info)
  const triggers: TaskTriggerInfo[] = info.Triggers ?? []
  const lastEnd = info.LastExecutionResult?.EndTimeUtc ? Date.parse(info.LastExecutionResult.EndTimeUtc) : null
  const next = nextRun(triggers, now, lastEnd)
  const fullWhen = (ms: number) => `${whenText(ms, now, lang, false)}, ${new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric' }).format(ms)} · ${new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }).format(ms)}`
  const save = (list: TaskTriggerInfo[], done: string) => setTriggers.mutate(list, { onSuccess: () => notice(done) })

  return (
    <DashPage name="task">
      <PageBar
        title={<bdi dir="auto">{row.name}</bdi>}
        parent={{ label: t('web_admin_maint_tab_tasks'), to: nav.admin.tasks() }}
        end={
          row.result === 'running' ? (
            <AdminButton kind="text" onClick={() => setStopping(true)} disabled={row.cancelling} data-admin-action="stop-task">
              {t('web_admin_overview_stop')}
            </AdminButton>
          ) : (
            <AdminButton kind="text" onClick={() => start.mutate(taskId)} loading={start.isPending} data-admin-action="run-task">
              <LineIcon name="play" size={14} />
              {t('web_admin_maint_run_now')}
            </AdminButton>
          )
        }
      />
      <PanelColumns
        start={
          <>
            <Panel name="last-run" title={t('web_admin_maint_last_run')}>
              {row.result === 'running' ? (
                <div className={styles.runningBlock}>
                  <ProgressBar2 value={row.percent ?? 0} label={row.name} size={6} />
                  <span className={styles.muted}>{row.percent != null ? `${Math.round(row.percent)}%` : t('web_admin_overview_task_waiting')}</span>
                </div>
              ) : row.lastRan == null ? (
                <PanelNote>{t('web_admin_maint_never_ran')}</PanelNote>
              ) : (
                <div>
                  <FormRow label={t('web_admin_maint_started')}>
                    <RowValue>{fullWhen(row.lastRan)}</RowValue>
                  </FormRow>
                  <FormRow label={t('web_admin_maint_col_took')}>
                    <RowValue>{row.took != null ? tookText(row.took) : '—'}</RowValue>
                  </FormRow>
                  <FormRow label={t('web_admin_maint_col_result')}>
                    {row.result === 'failed' ? <Badge tone="err">{t('web_admin_maint_failed')}</Badge> : <RowValue>{t(row.result === 'cancelled' ? 'web_admin_maint_cancelled' : 'web_admin_maint_completed')}</RowValue>}
                  </FormRow>
                  {row.error && (
                    <p className={styles.serverSays} role="alert" data-admin-task-error>
                      <LineIcon name="error" size={16} />
                      <span>
                        <strong>{t('web_admin_maint_server_says')}</strong> “{row.error}”
                      </span>
                    </p>
                  )}
                  <Link to={nav.admin.logViewer(dayLog(row.lastRan))} className={styles.pageLink} data-focusable data-admin-task-log>
                    {t('web_admin_maint_open_log')}
                  </Link>
                </div>
              )}
            </Panel>
            <Panel
              name="triggers"
              title={t('web_admin_maint_triggers')}
              end={
                <AdminButton kind="text" onClick={() => setEditing({ index: null })} data-admin-action="add-trigger">
                  <LineIcon name="plus" />
                  {t('web_admin_maint_add_trigger')}
                </AdminButton>
              }
            >
              <p className={styles.help}>{t('web_admin_maint_triggers_help')}</p>
              {triggers.length === 0 ? (
                <PanelNote>{t('web_admin_maint_no_triggers')}</PanelNote>
              ) : (
                <ul className={styles.triggers}>
                  {triggers.map((tr, i) => {
                    const { title, sub } = triggerText(toDraft(tr))
                    return (
                      <li key={i} className={styles.trigger} data-admin-trigger={i} data-admin-row>
                        <LineIcon name="clock" size={20} />
                        <span className={styles.triggerText}>
                          <span className={styles.triggerTitle}>{title}</span>
                          {sub && <span className={styles.muted}>{sub}</span>}
                        </span>
                        <span className={devices.rowActions}>
                          <button type="button" className={devices.rowAction} onClick={() => setEditing({ index: i })} data-focusable data-admin-trigger-action="edit">
                            {t('web_admin_maint_edit')}
                          </button>
                          <button type="button" className={`${devices.rowAction} ${devices.danger}`} onClick={() => setRemoving(i)} data-focusable data-admin-trigger-action="remove">
                            {t('web_admin_maint_remove')}
                          </button>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Panel>
          </>
        }
        end={
          <Panel name="about" title={t('web_admin_maint_about')}>
            <div>
              {info.Description && <p className={styles.help}>{info.Description}</p>}
              <FormRow label={t('web_admin_maint_col_category')}>
                <RowValue>{row.category}</RowValue>
                {row.fromPlugin && <Badge>{t('web_admin_maint_from_plugin')}</Badge>}
              </FormRow>
              <FormRow label={t('web_admin_maint_key')}>
                <code className={styles.mono}>{info.Key}</code>
              </FormRow>
              <FormRow label={t('web_admin_maint_next_run')}>
                <RowValue>{next != null ? t('web_admin_maint_next_in', { p1: fullWhen(next).replace(/ · /, ', '), p2: new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(Math.round((next - now) / 60_000) >= 60 ? Math.round((next - now) / 3_600_000) : Math.max(1, Math.round((next - now) / 60_000)), Math.round((next - now) / 60_000) >= 60 ? 'hour' : 'minute') }) : t('web_admin_maint_next_none')}</RowValue>
              </FormRow>
            </div>
          </Panel>
        }
      />
      <TriggerDialog
        open={editing != null}
        initial={editing?.index != null ? toDraft(triggers[editing.index]!) : null}
        busy={setTriggers.isPending}
        onClose={() => setEditing(null)}
        onSave={(tr) => {
          const index = editing?.index ?? null
          const list = index == null ? [...triggers, tr] : triggers.map((x, i) => (i === index ? tr : x))
          setTriggers.mutate(list, {
            onSuccess: () => {
              setEditing(null)
              notice(t(index == null ? 'web_admin_maint_trigger_added' : 'web_admin_maint_trigger_saved'))
            },
          })
        }}
      />
      <AdminConfirm
        open={removing != null}
        tone="danger"
        title={t('web_admin_maint_remove_trigger_title')}
        body={removing != null && triggers[removing] ? t('web_admin_maint_remove_trigger_body', { p1: triggerText(toDraft(triggers[removing]!)).title }) : null}
        cancelLabel={t('web_admin_api_cancel')}
        confirmLabel={t('web_admin_maint_remove')}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const i = removing
          setRemoving(null)
          if (i != null) save(triggers.filter((_, j) => j !== i), t('web_admin_maint_trigger_removed'))
        }}
      />
      <AdminConfirm
        open={stopping}
        title={t('web_admin_overview_stop_title')}
        body={t('web_admin_maint_stop_body', { p1: row.name, p2: row.percent != null ? Math.round(row.percent) : 0 })}
        cancelLabel={t('web_admin_api_cancel')}
        confirmLabel={t('web_admin_overview_stop_confirm')}
        onCancel={() => setStopping(false)}
        onConfirm={() => {
          setStopping(false)
          stop.mutate(taskId)
        }}
      />
    </DashPage>
  )
}
