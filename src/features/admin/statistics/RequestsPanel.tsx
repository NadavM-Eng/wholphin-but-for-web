// Statistics › "Requests and who watched them": search, order, the chips with their counts ("Nobody watched" with how long ago it arrived), and the table of requests with the requester's and the others' watching, a page at a time.
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BlockEmpty } from '../overview/BlockStates'
import { Avatar } from '../ui/Avatar'
import { adminBytes } from '../ui/bytes'
import { adminWhen } from '../ui/adminWhen'
import { Chip as ChipButton } from '../ui/Chip'
import { DataTable, useDataTable, type TableColumn } from '../ui/DataTable'
import { LineIcon } from '../ui/LineIcon'
import { Pager } from '../ui/Pager'
import { Panel } from '../ui/Panel'
import { Select } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import styles from './Statistics.module.css'
import { StatsOthersCell } from './StatsOthersCell'
import { StatsTitleCell } from './StatsTitleCell'
import { CHIPS, chipCounts, inChip, OLDER_THAN_DAYS, SORTS, visibleRows, type Chip, type RequestRow, type Sort } from './statsModel'

const PAGE_SIZE = 30
const DAY = 86_400_000

export type RequestsPanelProps = {
  rows: readonly RequestRow[]
  now: number
  chip: Chip
  olderThan: number
  sort: Sort
  onChip: (chip: Chip) => void
  onOlderThan: (days: number) => void
  onSort: (sort: Sort) => void
}

export function RequestsPanel({ rows, now, chip, olderThan, sort, onChip, onOlderThan, onSort }: RequestsPanelProps) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const counts = useMemo(() => chipCounts(rows, olderThan, now), [rows, olderThan, now])
  const list = useMemo(() => visibleRows(rows, chip, olderThan, query, sort, now, lang), [rows, chip, olderThan, query, sort, now, lang])
  const nobody = chip === 'nobody'

  // the Order list sorts this table (newest request, or arrived longest ago), so its headers do not sort
  const columns = useMemo((): TableColumn<RequestRow>[] => {
    const when = (ms: number) => adminWhen(ms, now, lang)
    const status = (r: RequestRow) => t(`web_admin_stats_${r.state === 'pending' ? 'pending' : r.state === 'approved' ? 'approved' : r.state === 'declined' ? 'declined' : 'failed'}`)
    const cols: TableColumn<RequestRow>[] = [
      { id: 'title', header: t('web_admin_stats_c_title'), width: 260, cell: (r) => <StatsTitleCell row={r} /> },
      {
        id: 'by',
        header: t('web_admin_stats_c_by'),
        width: 170,
        cell: (r) => (
          <span className={styles.person}>
            <Avatar name={r.requester.name} id={r.requester.id} size={24} />
            <span className={styles.personText}>
              <span dir="auto">{r.requester.name}</span>
              <span className={styles.meta}>{when(r.requestedAt)}</span>
            </span>
          </span>
        ),
      },
      {
        id: 'arrived',
        header: t('web_admin_stats_c_arrived'),
        width: 190,
        cell: (r) =>
          r.state !== 'arrived' ? (
            <span className={styles.state}>
              <span className={styles.dot} data-state={r.state} aria-hidden="true" />
              {status(r)}
            </span>
          ) : r.arrivedAt ? (
            <span className={styles.personText}>
              <span>{when(r.arrivedAt)}</span>
              {nobody && <span className={styles.meta}>{t('web_admin_stats_days_ago', { count: Math.floor((now - r.arrivedAt) / DAY) })}</span>}
            </span>
          ) : (
            '–'
          ),
      },
      {
        id: 'own',
        header: t('web_admin_stats_c_own'),
        width: 130,
        cell: (r) =>
          r.state !== 'arrived' ? (
            '–'
          ) : (
            <span className={styles.state} data-state={r.requesterWatched}>
              {r.requesterWatched === 'finished' && <LineIcon name="ok" size={16} />}
              {t(r.requesterWatched === 'finished' ? 'web_admin_stats_finished' : r.requesterWatched === 'started' ? 'web_admin_stats_started' : 'web_admin_stats_not_yet')}
            </span>
          ),
      },
      {
        id: 'others',
        header: t('web_admin_stats_c_others'),
        width: 220,
        cell: (r) => (r.state !== 'arrived' ? '–' : <StatsOthersCell others={r.others} now={now} />),
      },
      nobody
        ? { id: 'size', header: t('web_admin_stats_c_size'), width: 110, align: 'end', cell: (r) => (r.sizeBytes != null ? adminBytes(r.sizeBytes, lang) : '–') }
        : {
            id: 'first',
            header: t('web_admin_stats_c_first'),
            width: 130,
            cell: (r) => (r.daysToFirst == null ? '–' : r.daysToFirst === 0 ? t('web_admin_stats_same_day') : t('web_admin_stats_days_after', { count: r.daysToFirst })),
          },
    ]
    return cols
  }, [t, lang, now, nobody])
  // the "Nobody watched" view has its own columns (Size instead of First watch), so its own saved choices
  const table = useDataTable(nobody ? 'stats-nobody' : 'stats-requests', t('web_admin_stats_requests'), columns, { id: 'arrived', desc: false })
  const start = (Math.max(1, page) - 1) * pageSize
  const shown = list.slice(start, start + pageSize)

  const pick = (c: Chip) => {
    onChip(c)
    setPage(1)
  }
  return (
    <Panel
      name="stats-requests"
      title={t('web_admin_stats_requests')}
      end={
        <div className={styles.filters}>
          <TextInput
            value={query}
            onChange={(v) => {
              setQuery(v)
              setPage(1)
            }}
            label={t('web_admin_stats_search')}
            placeholder={t('web_admin_stats_search')}
            width={220}
            className={styles.searchField}
            name="search"
          />
          <Select value={sort} onChange={(v) => onSort(v as Sort)} options={SORTS.map((s) => ({ value: s, label: t(`web_admin_stats_sort_${s}`) }))} label={t('web_admin_stats_sort')} width={240} className={styles.sortSelect} name="stats-sort" />
        </div>
      }
    >
      <div className={styles.chips} role="group" aria-label={t('web_admin_stats_chips')}>
        {CHIPS.map((c) => (
          <ChipButton key={c} on={chip === c} onClick={() => pick(c)}>
            {t(`web_admin_stats_f_${c}`)}
            <span className={styles.chipCount}>{counts[c]}</span>
          </ChipButton>
        ))}
      </div>
      {nobody && (
        <div className={styles.older}>
          <span>{t('web_admin_stats_older_than')}</span>
          <Select
            value={String(olderThan)}
            onChange={(v) => {
              onOlderThan(Number(v))
              setPage(1)
            }}
            options={OLDER_THAN_DAYS.map((d) => ({
              value: String(d),
              label: t('web_admin_stats_older_count', { p1: t('web_admin_stats_days_ago', { count: d }), p2: rows.filter((r) => inChip(r, 'nobody', d, now)).length }),
            }))}
            label={t('web_admin_stats_older_than')}
            width={200}
            name="older-than"
          />
          <span>{t('web_admin_stats_nobody_note')}</span>
        </div>
      )}
      {list.length === 0 ? (
        <BlockEmpty text={t('web_admin_stats_empty_title')} icon="search" />
      ) : (
        <>
          <DataTable table={table} rows={shown} className={styles.requestsTable} rowKey={(r) => String(r.id)} rowProps={(r) => ({ 'data-admin-stats-request': String(r.id), 'data-state': r.state })} />
          <Pager
            page={page}
            pageSize={pageSize}
            total={list.length}
            onChange={(n) => {
              setPage(n.page)
              setPageSize(n.pageSize)
            }}
          />
        </>
      )}
    </Panel>
  )
}
