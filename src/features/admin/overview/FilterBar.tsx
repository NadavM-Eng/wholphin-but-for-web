// The Overview's top bar (design D): the title, the chart filters (period, library, person), Refresh, the quick actions and, when needed, the restart line at its end.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { MaterialIcon } from '../../../ui'
import { RestartBanner } from '../shell/RestartBanner'
import { QuickActionsRow } from '../shell/QuickActionsRow'
import { Select } from '../ui/Select'
import styles from './Dash.module.css'
import { addDays, localDay, periodStart, type LibraryRef } from './statsModel'
import { PERIODS, type OverviewFilters } from './useOverviewFilters'
import { useNow } from './useNow'

export type FilterBarProps = {
  filters: OverviewFilters
  onChange: (next: Partial<OverviewFilters>) => void
  libraries: readonly LibraryRef[]
  users: readonly LibraryRef[]
  onRefresh: () => void
  refreshing: boolean
  /** No quick actions or filters when the account may not read the admin data. */
  forbidden: boolean
}

export function FilterBar({ filters, onChange, libraries, users, onRefresh, refreshing, forbidden }: FilterBarProps) {
  const { t, i18n } = useTranslation()
  const now = useNow(60_000)
  const range = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric' })
    return (days: number) => fmt.formatRange(new Date(periodStart(now, days)), new Date(addDays(localDay(now), 0)))
  }, [i18n.language, now])

  const periodOptions = PERIODS.map((d) => ({ value: String(d), label: t('web_admin_overview_period_option', { count: d, p1: range(d) }) }))
  // an id from the address that is not (or no longer) on the server still shows, so the select never lies about the filter
  const libOptions = [
    { value: '', label: t('web_admin_overview_library_all') },
    ...libraries.map((l) => ({ value: l.id, label: l.name })),
    ...(filters.libraryId && !libraries.some((l) => l.id === filters.libraryId) ? [{ value: filters.libraryId, label: '…' }] : []),
  ]
  const userOptions = [
    { value: '', label: t('web_admin_overview_person_all') },
    ...users.map((u) => ({ value: u.id, label: u.name })),
    ...(filters.userId && !users.some((u) => u.id === filters.userId) ? [{ value: filters.userId, label: '…' }] : []),
  ]

  return (
    <header className={styles.bar} data-admin-filter-bar>
      <h1 className={styles.title}>{t('web_admin_overview_title')}</h1>
      {!forbidden && (
        <div className={styles.filters} role="group" aria-label={t('web_admin_overview_filters')}>
          <Select
            value={String(filters.days)}
            onChange={(v) => onChange({ days: Number(v) })}
            options={periodOptions}
            label={t('web_admin_overview_period')}
            width={360}
            className={styles.select}
            name="period"
          />
          <Select
            value={filters.libraryId ?? ''}
            onChange={(v) => onChange({ libraryId: v || null })}
            options={libOptions}
            label={t('web_admin_overview_library')}
            width={260}
            className={styles.select}
            name="library"
          />
          <Select
            value={filters.userId ?? ''}
            onChange={(v) => onChange({ userId: v || null })}
            options={userOptions}
            label={t('web_admin_overview_person')}
            width={260}
            className={styles.select}
            name="person"
          />
          <button
            type="button"
            className={styles.refresh}
            aria-label={t('web_admin_overview_refresh')}
            title={t('web_admin_overview_refresh')}
            aria-busy={refreshing || undefined}
            onClick={onRefresh}
            data-focusable
            data-admin-refresh
          >
            <MaterialIcon name="refresh" size={20} />
          </button>
        </div>
      )}
      <div className={styles.barEnd}>
        {!forbidden && <QuickActionsRow />}
        <RestartBanner inline />
      </div>
    </header>
  )
}
