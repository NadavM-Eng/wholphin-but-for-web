// "Others who watched" in Statistics: up to three faces and the names, "Nobody" when none; the tip lists each person with Finished or Started and when.
import { useTranslation } from 'react-i18next'
import { Avatar } from '../ui/Avatar'
import { adminWhen } from '../ui/adminWhen'
import styles from './Statistics.module.css'
import type { Viewer } from './statsModel'

const FACES = 3

export function StatsOthersCell({ others, now }: { others: readonly Viewer[]; now: number }) {
  const { t, i18n } = useTranslation()
  if (others.length === 0) return <span className={styles.muted}>{t('web_admin_stats_nobody')}</span>
  const tip = others
    .map((o) => [o.person.name, t(o.state === 'finished' ? 'web_admin_stats_finished' : 'web_admin_stats_started'), o.lastAt ? adminWhen(o.lastAt, now, i18n.language) : null].filter(Boolean).join(' · '))
    .join('\n')
  return (
    <span className={styles.others} data-tip={tip} data-tip-title={t('web_admin_stats_watched_by', { count: others.length })} tabIndex={0} data-admin-stats-others>
      <span className={styles.faces} aria-hidden="true">
        {others.slice(0, FACES).map((o) => (
          <Avatar key={o.person.id} name={o.person.name} id={o.person.id} size={24} />
        ))}
        {others.length > FACES && <span className={styles.more}>+{others.length - FACES}</span>}
      </span>
      <span className={styles.names} dir="auto">
        {new Intl.ListFormat(i18n.language, { style: 'narrow', type: 'conjunction' }).format(others.map((o) => o.person.name))}
      </span>
    </span>
  )
}
