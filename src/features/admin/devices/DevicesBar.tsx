// The top bar of Devices and activity: the title, the Activity and Devices tabs (two addresses, one subject), and the page's own action at its end.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import { nav } from '../../../app/nav'
import { PageBar } from '../ui/PageBar'
import styles from './Devices.module.css'

export function DevicesBar({ end, children }: { end?: ReactNode; children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <PageBar title={t('web_admin_shell_subject_devices')} end={end}>
      <nav className={styles.tabs} aria-label={t('web_admin_devices_tabs')}>
        <NavLink to={nav.admin.activity()} className={styles.tab} data-focusable data-admin-tab="activity">
          {t('web_admin_devices_tab_activity')}
        </NavLink>
        <NavLink to={nav.admin.devices()} end className={styles.tab} data-focusable data-admin-tab="devices">
          {t('web_admin_devices_tab_devices')}
        </NavLink>
      </nav>
      {children}
    </PageBar>
  )
}
