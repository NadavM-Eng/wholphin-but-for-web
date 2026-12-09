// What happened to one person's requests in Statistics: one bar split into arrived, waiting, declined and failed, read out as a sentence.
import { useTranslation } from 'react-i18next'
import styles from './Statistics.module.css'
import type { PersonRequests } from './statsModel'

const PARTS = ['arrived', 'waiting', 'declined', 'failed'] as const

export function StatsOutcomeBar({ p }: { p: PersonRequests }) {
  const { t } = useTranslation()
  const label = t('web_admin_stats_outcome', { p1: p.arrived, p2: p.waiting, p3: p.declined, p4: p.failed })
  return (
    <span className={styles.bar} role="img" aria-label={label} data-tip={label}>
      {PARTS.map((k) => (p[k] > 0 ? <span key={k} data-part={k} style={{ inlineSize: `${(p[k] / p.requests) * 100}%` }} /> : null))}
    </span>
  )
}
