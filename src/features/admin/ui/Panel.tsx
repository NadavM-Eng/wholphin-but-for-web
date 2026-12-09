// One panel of an admin page in design D: a filled block with its heading (and an optional line under it), an optional link at the heading's end, then its body.
import clsx from 'clsx'
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import styles from './Panel.module.css'

export type PanelProps = {
  /** Anchor the tiles scroll to. */
  id?: string
  title: string
  end?: ReactNode
  /** Grid columns out of 12 on a wide page; narrower pages stack panels. Omit inside `PanelColumns`. */
  span?: 3 | 4 | 5 | 6 | 8 | 12
  /** A small mark right after the title, such as a count badge. */
  mark?: ReactNode
  /** A quiet line under the title ("Plays, from Playback Reporting"). */
  sub?: ReactNode
  className?: string
  children?: ReactNode
  /** Marker for tests and pictures. */
  name: string
  /** New data is on its way while the old stays (K-Tables "refreshing"): a thin moving line under the head, the body dimmed. */
  refreshing?: boolean
}

export function Panel({ id, title, mark, sub, end, span, className, children, name, refreshing }: PanelProps) {
  const headingId = useId()
  return (
    <section id={id} aria-labelledby={headingId} className={clsx(styles.panel, span && styles[`span${span}`], className)} data-admin-panel={name} aria-busy={refreshing || undefined}>
      <div className={styles.panelHead}>
        <div className={styles.titles}>
          <h2 id={headingId} className={styles.panelTitle}>
            {title}
            {mark}
          </h2>
          {sub && <p className={styles.sub}>{sub}</p>}
        </div>
        {end != null && end !== false && <div className={styles.end}>{end}</div>}
      </div>
      {refreshing && <span className={styles.refreshLine} aria-hidden="true" />}
      {children}
    </section>
  )
}

/** A quiet one-line note inside a panel: what a chart cannot show, or why; `warn` for partial data (K-Tables "partial": a tinted note with a warning sign). */
export function PanelNote({ children, warn }: { children: ReactNode; warn?: boolean }) {
  return (
    <p className={clsx(styles.note, warn && styles.noteWarn)} data-admin-panel-note>
      {warn && (
        <svg className={styles.noteIcon} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 4l9 16H3z" />
          <path d="M12 10v4M12 17v.5" />
        </svg>
      )}
      {children}
    </p>
  )
}

/** A first load (K-Tables "first load"): grey rows where the content will be. */
export function PanelSkeleton({ rows = 4 }: { rows?: number }) {
  const { t } = useTranslation()
  const widths = ['70%', '55%', '82%', '64%']
  return (
    <div className={styles.skeleton} role="status" aria-busy="true" aria-label={t('web_admin_overview_loading')}>
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className={styles.skeletonRow}>
          <span className={styles.skeletonDot} />
          <span className={styles.skeletonBar} style={{ inlineSize: widths[i % widths.length] }} />
        </span>
      ))}
    </div>
  )
}

/** The 12-column grid the panels of a dashboard page sit on (design D rows of different widths). */
export function PanelGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx(styles.grid, className)}>{children}</div>
}

/** Two independent columns of panels (settings pages): each column stacks its own panels; one column on narrow pages. */
export function PanelColumns({ start, end }: { start: ReactNode; end: ReactNode }) {
  return (
    <div className={styles.columns}>
      <div className={styles.column}>{start}</div>
      <div className={styles.column}>{end}</div>
    </div>
  )
}
