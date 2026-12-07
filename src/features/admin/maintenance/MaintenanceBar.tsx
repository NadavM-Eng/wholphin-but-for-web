// The top bar of Maintenance (boards M-Tasks, M-Backups, M-Logs): the title and the Scheduled tasks, Backups and Logs tabs (three addresses, one subject), the page's action at its end.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import { nav } from '../../../app/nav'
import devices from '../devices/Devices.module.css'
import { PageBar } from '../ui/PageBar'

export function MaintenanceBar({ end }: { end?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <PageBar title={t('web_admin_shell_subject_maintenance')} end={end}>
      <nav className={devices.tabs} aria-label={t('web_admin_maint_tabs')}>
        <NavLink to={nav.admin.tasks()} className={devices.tab} data-focusable data-admin-tab="tasks">
          {t('web_admin_maint_tab_tasks')}
        </NavLink>
        <NavLink to={nav.admin.backups()} className={devices.tab} data-focusable data-admin-tab="backups">
          {t('web_admin_maint_tab_backups')}
        </NavLink>
        <NavLink to={nav.admin.logs()} end className={devices.tab} data-focusable data-admin-tab="logs">
          {t('web_admin_maint_tab_logs')}
        </NavLink>
      </nav>
    </PageBar>
  )
}

