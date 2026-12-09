// A request's title cell in Statistics: the poster when the title is in the library, the title (its own direction), "2024 · Movie" under it, and a 4K badge.
import { useTranslation } from 'react-i18next'
import { itemImageUrl } from '../../../api/images'
import { Badge } from '../ui/Badge'
import styles from './Statistics.module.css'
import type { RequestRow } from './statsModel'

export function StatsTitleCell({ row }: { row: RequestRow }) {
  const { t } = useTranslation()
  const poster = row.itemId && row.imageTag ? itemImageUrl({ Id: row.itemId, ImageTags: { Primary: row.imageTag } }, 'Primary', { height: 48 }) : null
  const kind = t(row.kind === 'tv' ? 'web_admin_stats_show' : 'web_admin_stats_movie')
  return (
    <span className={styles.titleCell}>
      {poster ? <img className={styles.poster} src={poster} alt="" loading="lazy" /> : <span className={styles.poster} aria-hidden="true" />}
      <span className={styles.titleText}>
        <span className={styles.titleName}>
          <span dir="auto" data-tip={row.title} data-tip-when="overflow">
            {row.title}
          </span>
          {row.is4k && <Badge>4K</Badge>}
        </span>
        <span className={styles.meta}>{row.year ? `${row.year} · ${kind}` : kind}</span>
      </span>
    </span>
  )
}
