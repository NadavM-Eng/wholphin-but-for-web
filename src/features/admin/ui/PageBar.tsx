// The top bar of an admin page in design D: a parent link ("Users ›", which replaces the app's floating Back button), the title, a quiet line or controls after it, actions, the display menu and the restart line at its end; a rule under it.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useHideBackButton } from '../../../app/shell'
import { DisplayMenu } from '../shell/DisplayMenu'
import { RestartBanner } from '../shell/RestartBanner'
import styles from './PageBar.module.css'

export type PageBarProps = {
  title: ReactNode
  /** The page above this one ("Users" for a user). */
  parent?: { label: string; to: string }
  /** A quiet line after the title ("Last seen 2 minutes ago · 4 devices"). */
  sub?: ReactNode
  /** Controls after the title (search, filters). */
  children?: ReactNode
  /** At the bar's end (main action); the restart line follows it on every page when the server needs one. */
  end?: ReactNode
}

export function PageBar({ title, parent, sub, children, end }: PageBarProps) {
  const { t } = useTranslation()
  useHideBackButton(parent != null)
  return (
    <header className={styles.bar} data-admin-page-bar>
      {parent && (
        <nav aria-label={t('web_admin_kit_breadcrumb')} className={styles.parent}>
          <Link to={parent.to} className={styles.parentLink} data-focusable>
            {parent.label}
          </Link>
          <span className={styles.chevron} aria-hidden="true">
            ›
          </span>
        </nav>
      )}
      <h1 className={styles.title} dir="auto">
        {title}
      </h1>
      {sub && <p className={styles.sub}>{sub}</p>}
      {children && <div className={styles.controls}>{children}</div>}
      <div className={styles.end}>
        {end}
        <DisplayMenu />
        <RestartBanner inline />
      </div>
    </header>
  )
}

/** A page of design D: the container the panels and tiles size against, with 16px between its blocks. */
export function DashPage({ children, name }: { children: ReactNode; name: string }) {
  return (
    <div className={styles.page} data-admin-page={name}>
      {children}
    </div>
  )
}
