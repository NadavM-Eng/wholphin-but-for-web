// The paging row of the activity log and the device list in design D: rows per page at the start, "1–30 of 214 events · page 1 of 8" in the middle, Previous and Next as quiet buttons at the end.
import { useTranslation } from 'react-i18next'
import { AdminButton } from '../ui/AdminButton'
import { Select } from '../ui/Select'
import styles from './Devices.module.css'

export const LOG_PAGE_SIZES = [30, 60, 100] as const

export type LogPagerProps = {
  /** 0-based. */
  page: number
  perPage: number
  total: number
  /** "events" or "plays" in the middle text. */
  noun: 'events' | 'plays'
  onChange: (next: { page: number; perPage: number }) => void
}

export function LogPager({ page, perPage, total, noun, onChange }: LogPagerProps) {
  const { t, i18n } = useTranslation()
  const pages = Math.max(1, Math.ceil(total / perPage))
  const current = Math.min(page, pages - 1)
  const num = (n: number) => n.toLocaleString(i18n.language)
  const from = total === 0 ? 0 : current * perPage + 1
  const to = Math.min(total, (current + 1) * perPage)
  return (
    <div className={styles.pager} data-admin-pager>
      <label className={styles.pagerSize}>
        <span>{t('web_admin_kit_rows_per_page')}</span>
        <Select
          value={String(perPage)}
          onChange={(v) => onChange({ page: Math.floor((current * perPage) / Number(v)), perPage: Number(v) })}
          options={LOG_PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
          label={t('web_admin_kit_rows_per_page')}
          width={80}
          name="per-page"
        />
      </label>
      <span className={styles.pagerText} aria-live="polite">
        {pages > 1
          ? t(`web_admin_devices_range_${noun}_pages`, { p1: num(from), p2: num(to), p3: num(total), p4: num(current + 1), p5: num(pages) })
          : t(`web_admin_devices_range_${noun}`, { p1: num(from), p2: num(to), p3: num(total) })}
      </span>
      <span className={styles.pagerButtons}>
        <AdminButton kind="text" disabled={current <= 0} onClick={() => onChange({ page: current - 1, perPage })} data-admin-page-prev>
          {t('web_admin_kit_previous')}
        </AdminButton>
        <AdminButton kind="text" disabled={current >= pages - 1} onClick={() => onChange({ page: current + 1, perPage })} data-admin-page-next>
          {t('web_admin_kit_next')}
        </AdminButton>
      </span>
    </div>
  )
}
