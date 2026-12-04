// One panel of an admin page in design D: a filled block with its heading (and an optional line under it), an optional link at the heading's end, then its body.
import clsx from 'clsx'
import { useId, type ReactNode } from 'react'
import styles from './Panel.module.css'

export type PanelProps = {
  /** Anchor the tiles scroll to. */
  id?: string
  title: string
  end?: ReactNode
  /** Grid columns out of 12 on a wide page; narrower pages stack panels. Omit inside `PanelColumns`. */
  span?: 3 | 4 | 5 | 6 | 8 | 12
  /** A quiet line under the title ("Plays, from Playback Reporting"). */
  sub?: ReactNode
  className?: string
  children?: ReactNode
  /** Marker for tests and pictures. */
  name: string
}

export function Panel({ id, title, sub, end, span, className, children, name }: PanelProps) {
  const headingId = useId()
  return (
    <section id={id} aria-labelledby={headingId} className={clsx(styles.panel, span && styles[`span${span}`], className)} data-admin-panel={name}>
      <div className={styles.panelHead}>
        <div className={styles.titles}>
          <h2 id={headingId} className={styles.panelTitle}>
            {title}
          </h2>
          {sub && <p className={styles.sub}>{sub}</p>}
        </div>
        {end}
      </div>
      {children}
    </section>
  )
}

/** A quiet one-line note inside a panel: what a chart cannot show, or why. */
export function PanelNote({ children }: { children: ReactNode }) {
  return (
    <p className={styles.note} data-admin-panel-note>
      {children}
    </p>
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
