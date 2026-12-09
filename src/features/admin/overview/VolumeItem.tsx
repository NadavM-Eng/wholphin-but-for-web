// One media volume line: name · free space, the bar, the percent; the used space shows on hover, keyboard focus or a tap of the name.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { adminBytes } from '../ui/bytes'
import { DISK_WARN_PERCENT, type DiskUsage } from '../api/useAttention'
import { ProgressBar2 } from '../ui/ProgressBar2'
import styles from './Overview.module.css'

export function VolumeItem({ disk }: { disk: DiskUsage }) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const bytes = (n: number) => adminBytes(n, i18n.language)
  const full = disk.usedPercent >= DISK_WARN_PERCENT
  const used = t('web_admin_overview_volume_used', { p1: bytes(disk.totalBytes - disk.freeBytes), p2: bytes(disk.totalBytes) })
  return (
    <li className={styles.volume} data-admin-disk data-admin-row>
      <button
        type="button"
        className={`${styles.detailButton} ${styles.volumeName} ${disk.libraries.length > 1 ? styles.wrapName : ''}`}
        dir="auto"
        aria-expanded={open}
        data-tip={used}
        onClick={() => setOpen((o) => !o)}
        data-focusable
      >
        <span dir="auto">{disk.label}</span>
        <span className={`${styles.secondary} ${styles.muted}`}>
          {' · '}
          {t('web_admin_overview_volume_free', { p1: bytes(disk.freeBytes), p2: bytes(disk.totalBytes) })}
        </span>
      </button>
      <ProgressBar2
        value={disk.usedPercent}
        tone={full ? 'error' : 'accent'}
        label={t('web_admin_overview_storage_label', { p1: disk.label })}
        className={styles.taskBar}
      />
      <span className={`${styles.pct} ${full ? styles.full : ''}`}>{Math.round(disk.usedPercent)}%</span>
      <span className={styles.detailLine}>{used}</span>
    </li>
  )
}
