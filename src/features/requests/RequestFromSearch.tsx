// The search page's way into Request content when the library has nothing: 'Not in your library? Request "salt season"', carrying the typed words; shown only where Seerr is set up.
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useSeerrConfigured } from '../../api/seerr'
import { nav } from '../../app/nav'
import { CalIcon } from '../calendar/CalIcon'
import cal from '../calendar/calendar.module.css'
import styles from './RequestFromSearch.module.css'
import { isolate } from './requestText'

export function RequestFromSearch({ query, className }: { query: string; className?: string }) {
  const { t } = useTranslation()
  const available = useSeerrConfigured()
  const q = query.trim()
  if (!available || !q) return null
  return (
    <Link to={nav.requests({ q })} className={clsx(cal.cal, cal.interactive, styles.row, className)} data-focusable data-request-from-search>
      <span className={styles.icon} aria-hidden>
        <CalIcon name="request" size={20} />
      </span>
      <span className={styles.text}>{t('web_request_not_in_library', { q: isolate(q) })}</span>
      <span className={clsx(cal.mirror, styles.chevron)} aria-hidden>
        <CalIcon name="chevronEnd" size={18} />
      </span>
    </Link>
  )
}
