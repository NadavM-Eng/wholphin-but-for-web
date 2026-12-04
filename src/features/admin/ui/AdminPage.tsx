// The frame of one admin page: breadcrumb, h1, subtitle, header actions, a toolbar row and the "On this page" list.
import type { ReactNode } from 'react'
import { isForbiddenError } from '../shell/gate'
import { AdminForbidden } from './AdminForbidden'
import styles from './AdminPage.module.css'
import { Breadcrumb, type Crumb } from './Breadcrumb'
import { TocList, type TocEntry } from './TocList'

export type AdminPageProps = {
  title: string
  subtitle?: ReactNode
  /** The trail after "Admin"; leave out on Overview. */
  crumbs?: readonly Crumb[]
  /** Buttons at the end of the title row. */
  actions?: ReactNode
  /** One row under the title: search, filters, and the main action last. */
  toolbar?: ReactNode
  /** One entry per card (same ids as the cards). Gives the page its "On this page" list. */
  sections?: readonly TocEntry[]
  /** A failed read: a 403 shows the "no permission" box instead of the content. */
  error?: unknown
  children?: ReactNode
}

export function AdminPage({ title, subtitle, crumbs, actions, toolbar, sections, error, children }: AdminPageProps) {
  const forbidden = error != null && isForbiddenError(error)
  return (
    <div className={styles.page} data-admin-page>
      <header className={styles.header}>
        {crumbs && crumbs.length > 0 && <Breadcrumb crumbs={crumbs} />}
        <div className={styles.titleRow}>
          <div className={styles.titles}>
            <h1 className={styles.title}>{title}</h1>
            {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          </div>
          {actions && !forbidden && <div className={styles.actions}>{actions}</div>}
        </div>
      </header>
      {forbidden ? (
        <AdminForbidden />
      ) : (
        <>
          {toolbar && <div className={styles.toolbar}>{toolbar}</div>}
          {sections && sections.length > 0 ? (
            <div className={styles.body}>
              <div className={styles.content}>{children}</div>
              <TocList entries={sections} />
            </div>
          ) : (
            children
          )}
        </>
      )}
    </div>
  )
}
