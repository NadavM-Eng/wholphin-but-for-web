// One card of an admin page: surface with an optional title and help text; `wide` spans every column, tone 'danger' is the outlined last block.
import clsx from 'clsx'
import { useId, type ReactNode } from 'react'
import styles from './Card.module.css'

export type CardProps = {
  /** Anchor of the "On this page" list. */
  id?: string
  title?: ReactNode
  /** One line under the title. */
  description?: ReactNode
  /** Spans all columns of a CardFlow. */
  wide?: boolean
  /** 'danger': outlined in the error colour, no fill (destructive actions, last on a page). */
  tone?: 'default' | 'danger'
  /** Right of the title (a count, a small button). */
  headerEnd?: ReactNode
  className?: string
  children?: ReactNode
}

export function Card({ id, title, description, wide, tone = 'default', headerEnd, className, children }: CardProps) {
  const titleId = useId()
  return (
    <section
      id={id}
      className={clsx(styles.card, tone === 'danger' && styles.danger, wide && styles.wide, className)}
      aria-labelledby={title ? titleId : undefined}
      data-admin-card={id}
      data-wide={wide || undefined}
    >
      {(title || headerEnd) && (
        <header className={styles.header}>
          <div className={styles.titles}>
            {title && (
              <h2 id={titleId} className={styles.title}>
                {title}
              </h2>
            )}
            {description && <p className={styles.description}>{description}</p>}
          </div>
          {headerEnd && <div className={styles.headerEnd}>{headerEnd}</div>}
        </header>
      )}
      {children}
    </section>
  )
}
