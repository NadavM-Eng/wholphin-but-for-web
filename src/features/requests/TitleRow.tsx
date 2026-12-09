// One row of the Request content list: poster, the title as a link to our own page for it, "Film · 2025", (the request's date), one status and at most one button; on narrow screens the status goes under the title.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import cal from '../calendar/calendar.module.css'
import req from './requests.module.css'
import styles from './TitleRow.module.css'

export type TitleRowProps = {
  /** "Your requests" rows are lower, with a smaller poster and a date column. */
  variant: 'result' | 'request'
  posterUrl: string | null
  title: string
  /** Our own page for the title (library item or Discover details); never Seerr's site. */
  href: string | null
  sub: string
  date?: string | null
  status: ReactNode
  action: ReactNode
  /** Marker: data-request-row (type:tmdbId). */
  rowKey: string
}

export function TitleRow({ variant, posterUrl, title, href, sub, date, status, action, rowKey }: TitleRowProps) {
  return (
    <div className={clsx(styles.row, variant === 'request' && styles.request)} data-request-row={rowKey}>
      <span className={clsx(req.poster, styles.poster)} aria-hidden>
        {posterUrl && <img src={posterUrl} alt="" loading="lazy" decoding="async" />}
      </span>
      <span className={styles.text}>
        {href ? (
          <Link to={href} dir="auto" className={clsx(cal.title, styles.title)} data-focusable data-request-title>
            {title}
          </Link>
        ) : (
          <span dir="auto" className={clsx(cal.title, styles.title)}>
            {title}
          </span>
        )}
        <span className={styles.sub}>{sub}</span>
      </span>
      {variant === 'request' && <span className={styles.date}>{date}</span>}
      <span className={styles.status}>{status}</span>
      <span className={styles.action}>{action}</span>
    </div>
  )
}
