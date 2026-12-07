// The paging row under a long list: rows per page (30/60/90/120), "page x of y", Previous and Next.
import { useTranslation } from 'react-i18next'
import { AdminButton } from './AdminButton'
import { Select } from './Select'
import { PAGE_SIZES, clampPage, pageAfterSizeChange, pageCount } from './pagerMath'
import styles from './Pager.module.css'

export type PagerProps = {
  /** 1-based current page. */
  page: number
  pageSize: number
  /** Number of rows in the whole list. */
  total: number
  onChange: (next: { page: number; pageSize: number }) => void
}

export function Pager({ page, pageSize, total, onChange }: PagerProps) {
  const { t } = useTranslation()
  const last = pageCount(total, pageSize)
  const current = clampPage(page, total, pageSize)
  return (
    <div className={styles.pager}>
      <label className={styles.size}>
        <span className={styles.muted}>{t('web_admin_kit_rows_per_page')}</span>
        <Select
          value={String(pageSize)}
          onChange={(v: string) => {
            const size = Number(v)
            onChange({ page: pageAfterSizeChange(current, pageSize, size, total), pageSize: size })
          }}
          options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
          label={t('web_admin_kit_rows_per_page')}
          width={96}
        />
      </label>
      <span className={styles.muted} aria-live="polite">
        {t('web_admin_kit_page_of', { page: current, pages: last })}
      </span>
      <div className={styles.buttons}>
        <AdminButton kind="text" disabled={current <= 1} onClick={() => onChange({ page: current - 1, pageSize })}>
          <svg className={styles.back} viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" />
          </svg>
          {t('web_admin_kit_previous')}
        </AdminButton>
        <AdminButton kind="text" disabled={current >= last} onClick={() => onChange({ page: current + 1, pageSize })}>
          {t('web_admin_kit_next')}
        </AdminButton>
      </div>
    </div>
  )
}
