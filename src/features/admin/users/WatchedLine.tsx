// One watched title, a link to the item while it is still on the server, with when it was played: the Users list's "Last watched" cell and the user page's "Recently watched" rows.
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { nav } from '../../../app/nav'
import type { Watched } from '../api/lastWatched'
import { relativeTime } from '../overview/overviewModel'
import styles from './Users.module.css'

/** A watched title (a link to it while it is on the server) and when. */
/** `activity`: the person's plays in Devices and activity, linked from the "when". */
export function WatchedLine({ watched, now, lang, activity }: { watched: Watched; now: number; lang: string; activity?: string }) {
  const { t } = useTranslation()
  const title = watched.title ?? t('web_admin_users_watched_gone')
  const when = now - watched.at < 7 * 86_400_000 ? relativeTime(new Date(watched.at).toISOString(), now, lang) : new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric' }).format(watched.at)
  return (
    <span className={styles.watched}>
      {watched.exists && watched.itemId ? (
        <Link to={nav.item(watched.itemId)} className={styles.watchedTitle} dir="auto" data-focusable data-admin-watched-item>
          {title}
        </Link>
      ) : (
        <span className={styles.watchedTitle} dir="auto">
          {title}
        </span>
      )}
      {activity ? (
        <Link to={activity} className={`${styles.watchedWhen} ${styles.watchedWhenLink}`} data-focusable data-admin-person-activity>
          {when}
        </Link>
      ) : (
        <span className={styles.watchedWhen}>{when}</span>
      )}
    </span>
  )
}
