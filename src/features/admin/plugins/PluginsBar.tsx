// The top bar of Plugins (boards PL-Installed, PL-Catalogue, PL-Repositories): the title and the Installed, Catalogue and Repositories tabs, the page's action at its end.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import { nav } from '../../../app/nav'
import devices from '../devices/Devices.module.css'
import { PageBar } from '../ui/PageBar'

export function PluginsBar({ end }: { end?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <PageBar title={t('web_admin_shell_subject_plugins')} end={end}>
      <nav className={devices.tabs} aria-label={t('web_admin_plugins_tabs')}>
        <NavLink to={nav.admin.plugins()} end className={devices.tab} data-focusable data-admin-tab="installed">
          {t('web_admin_plugins_tab_installed')}
        </NavLink>
        <NavLink to={nav.admin.pluginCatalog()} className={devices.tab} data-focusable data-admin-tab="catalogue">
          {t('web_admin_plugins_tab_catalogue')}
        </NavLink>
        <NavLink to={nav.admin.pluginRepositories()} className={devices.tab} data-focusable data-admin-tab="repositories">
          {t('web_admin_plugins_tab_repositories')}
        </NavLink>
      </nav>
    </PageBar>
  )
}
