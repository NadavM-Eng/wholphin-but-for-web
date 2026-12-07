// A short ranked list of labelled bars (design D: "Most active", "Items by library"): name, a bar against the largest, the number.
import { useTranslation } from 'react-i18next'
import { shortNumber } from '../overview/statsModel'
import styles from './BarList.module.css'

export type BarItem = { key: string; label: string; value: number }

export function BarList({ items, label }: { items: readonly BarItem[]; label: string }) {
  const { i18n } = useTranslation()
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <ul className={styles.list} aria-label={label}>
      {items.map((item) => (
        <li key={item.key} className={styles.row} data-admin-bar={item.key} data-admin-row>
          <span className={styles.name} dir="auto" data-tip={item.label} data-tip-when="overflow">
            {item.label}
          </span>
          <span className={styles.track} aria-hidden="true">
            <span className={styles.fill} style={{ inlineSize: `${(item.value / max) * 100}%` }} />
          </span>
          <span className={styles.value}>{shortNumber(item.value, i18n.language)}</span>
        </li>
      ))}
    </ul>
  )
}
