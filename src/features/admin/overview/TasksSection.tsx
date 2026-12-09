// The Overview's "Running tasks" panel: each running task on one line (name · category, bar, percent) with a Stop button that asks first.
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { nav } from '../../../app/nav'
import { AdminConfirm } from '../ui/AdminConfirm'
import { useScheduledTasks } from '../api/queries'
import { useStopTask } from '../api/serverActions'
import { categoryLabel } from '../maintenance/maintenanceModel'
import { AdminButton } from '../ui/AdminButton'
import { ProgressBar2 } from '../ui/ProgressBar2'
import { BlockEmpty, BlockError, BlockLoading } from './BlockStates'
import dash from './Dash.module.css'
import styles from './Overview.module.css'
import { runningTasks, subjectLink, type RunningTask } from './overviewModel'
import { Panel } from '../ui/Panel'
import { TASKS_ID } from './sectionIds'

export function TasksSection() {
  const { t } = useTranslation()
  const query = useScheduledTasks()
  const rows = useMemo(() => runningTasks(query.data), [query.data])
  const stop = useStopTask()
  const [stopping, setStopping] = useState<RunningTask | null>(null)
  const all = subjectLink('maintenance', nav.admin.tasks())

  return (
    <Panel
      id={TASKS_ID}
      name="tasks"
      span={6}
      title={t('web_admin_overview_tasks')}
      end={
        all ? (
          <AdminButton kind="text" to={all} className={dash.headLink}>
            {t('web_admin_overview_tasks_all')}
          </AdminButton>
        ) : undefined
      }
    >
      {query.isError && !query.data ? (
        <BlockError onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <BlockLoading />
      ) : rows.length === 0 ? (
        <BlockEmpty text={t('web_admin_overview_tasks_empty')} />
      ) : (
        <ul className={styles.list}>
          {rows.map((task) => {
            const note = task.cancelling
              ? t('web_admin_overview_task_cancelling')
              : (categoryLabel(task.category, t) || (task.percent == null ? t('web_admin_overview_task_waiting') : null))
            return (
              <li key={task.id} className={styles.task} data-admin-task={task.id} data-admin-row>
                <span className={styles.taskName} dir="auto" data-tip={note ? `${task.name} · ${note}` : task.name}>
                  <span className={styles.primary} dir="auto">
                    {task.name}
                  </span>
                  {note && <span className={`${styles.secondary} ${styles.muted}`}> · {note}</span>}
                </span>
                <ProgressBar2
                  value={task.percent ?? 0}
                  label={t('web_admin_overview_task_progress', { p1: task.name })}
                  className={styles.taskBar}
                />
                <span className={styles.pct}>{task.percent == null ? '' : `${Math.round(task.percent)}%`}</span>
                <AdminButton
                  kind="text"
                  label={t('web_admin_overview_stop_task_label', { p1: task.name })}
                  disabled={task.cancelling}
                  onClick={() => setStopping(task)}
                  className={styles.stop}
                  data-admin-stop-task
                >
                  {t('web_admin_overview_stop')}
                </AdminButton>
              </li>
            )
          })}
        </ul>
      )}
      <AdminConfirm
        open={stopping != null}
        tone="danger"
        title={t('web_admin_overview_stop_title')}
        body={t('web_admin_overview_stop_body', { p1: stopping?.name ?? '' })}
        cancelLabel={t('web_admin_api_cancel')}
        confirmLabel={t('web_admin_overview_stop_confirm')}
        onCancel={() => setStopping(null)}
        onConfirm={() => {
          if (stopping) stop.mutate(stopping.id)
          setStopping(null)
        }}
      />
    </Panel>
  )
}
