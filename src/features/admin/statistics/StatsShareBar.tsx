// A share as a thin bar and its percentage ("Watched their own 81%") in Statistics' people table.
import { useTranslation } from 'react-i18next'
import styles from './Statistics.module.css'
import { percent } from './statsModel'

export function StatsShareBar({ share, tone }: { share: number | null; tone: 'own' | 'others' }) {
  const { i18n } = useTranslation()
  return (
    <span className={styles.share}>
      <span className={styles.bar} aria-hidden="true">
        <span className={styles.shareFill} data-tone={tone} style={{ inlineSize: `${Math.round((share ?? 0) * 100)}%` }} />
      </span>
      <span>{percent(share, i18n.language)}</span>
    </span>
  )
}
