// The Overview's top bar (design D): the title, the chart filters (period, library, person), the quick actions, the display menu and, when needed, the restart line at its end. The charts refresh by themselves (no Refresh button).
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DisplayMenu } from '../shell/DisplayMenu'
import { RestartBanner } from '../shell/RestartBanner'
import { QuickActionsRow } from '../shell/QuickActionsRow'
import { PeoplePicker } from '../ui/PeoplePicker'
import { Select } from '../ui/Select'
import styles from './Dash.module.css'
import { addDays, localDay, periodStart, type LibraryRef } from './statsModel'
import { useLogRetention } from '../api/statsQueries'
import { daysBetween } from '../ui/calendar'
import { DateRangePicker } from '../ui/DateRangePicker'
import { PERIODS, type OverviewFilters } from './useOverviewFilters'
import { useNow } from './useNow'

export type FilterBarProps = {
  filters: OverviewFilters
  onChange: (next: Partial<OverviewFilters>) => void
  libraries: readonly LibraryRef[]
  users: readonly LibraryRef[]
  /** No quick actions or filters when the account may not read the admin data. */
  forbidden: boolean
}

export function FilterBar({ filters, onChange, libraries, users, forbidden }: FilterBarProps) {
  const { t, i18n } = useTranslation()
  const now = useNow(60_000)
  const range = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric' })
    return (days: number) => fmt.formatRange(new Date(periodStart(now, days)), new Date(addDays(localDay(now), 0)))
  }, [i18n.language, now])

  const custom = filters.end != null
  const customFrom = custom ? addDays(filters.end!, -(filters.days - 1)) : null
  const customLabel = custom ? new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric' }).formatRange(new Date(customFrom!), new Date(filters.end!)) : ''
  const periodOptions = [
    ...PERIODS.map((d) => ({ value: String(d), label: t('web_admin_overview_period_option', { count: d, p1: range(d) }) })),
    // the custom range in force, then "Custom range…", which opens our range picker (board S-Overview-Users)
    ...(custom ? [{ value: 'custom', label: customLabel }] : []),
    { value: 'pick', label: t('web_admin_kit_range_custom') },
  ]
  // the period box the picker opens under, while it is open
  const [picking, setPicking] = useState<HTMLElement | null>(null)
  const periodBox = useRef<HTMLSpanElement>(null)
  const retention = useLogRetention()
  const keeps = retention.data ?? null
  const today = localDay(now)
  // an id from the address that is not (or no longer) on the server still shows, so the select never lies about the filter
  const libOptions = [
    { value: '', label: t('web_admin_overview_library_all') },
    ...libraries.map((l) => ({ value: l.id, label: l.name })),
    ...(filters.libraryId && !libraries.some((l) => l.id === filters.libraryId) ? [{ value: filters.libraryId, label: '…' }] : []),
  ]

  return (
    <header className={styles.bar} data-admin-filter-bar>
      <h1 className={styles.title}>{t('web_admin_overview_title')}</h1>
      {!forbidden && (
        <div className={styles.filters} role="group" aria-label={t('web_admin_overview_filters')}>
          <span ref={periodBox} className={styles.periodBox}>
            <Select
              value={custom ? 'custom' : String(filters.days)}
              onChange={(v) => (v === 'pick' ? setPicking(periodBox.current) : v !== 'custom' && onChange({ days: Number(v), end: null }))}
              options={periodOptions}
              label={t('web_admin_overview_period')}
              width={360}
              className={styles.select}
              name="period"
            />
          </span>
          {picking && (
            <DateRangePicker
              anchor={picking}
              from={customFrom ?? periodStart(now, filters.days)}
              to={filters.end ?? today}
              earliest={keeps != null ? addDays(today, -(keeps - 1)) : null}
              keepsDays={keeps}
              now={now}
              onCancel={() => setPicking(null)}
              onApply={(from, to) => {
                setPicking(null)
                onChange({ days: daysBetween(from, to), end: to })
              }}
            />
          )}
          <Select
            value={filters.libraryId ?? ''}
            onChange={(v) => onChange({ libraryId: v || null })}
            options={libOptions}
            label={t('web_admin_overview_library')}
            width={260}
            className={styles.select}
            name="library"
          />
          <PeoplePicker value={filters.people} onChange={(next) => onChange({ people: next })} people={users} label={t('web_admin_overview_person')} width={260} name="person" />
        </div>
      )}
      <div className={styles.barEnd}>
        {!forbidden && <QuickActionsRow />}
        <DisplayMenu />
        <RestartBanner inline />
      </div>
    </header>
  )
}
