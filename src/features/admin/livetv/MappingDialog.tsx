// The channel-mapping dialog (sheet S-LiveTv "Map channels"): every tuner channel of a guide provider with the guide channel it gets, a search, a filter (all, without a guide, per tuner), "Matched by name: N of M", Match by name again, and one Save for the provider's whole mapping list.
import type { ListingsProviderInfo, TunerHostInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { memo, useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMappingOptions, useSaveMappings } from '../api/livetv'
import { describeAdminError } from '../api/useAdminMutation'
import { BlockError, BlockLoading } from '../overview/BlockStates'
import { AdminButton } from '../ui/AdminButton'
import { AdminDialog } from '../ui/AdminDialog'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { Select, type SelectOption } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import dialog from '../users/UserDialogs.module.css'
import styles from './LiveTv.module.css'
import { chooseMapping, filterMappingRows, mappedValue, mappingModel, mappingsToSave, matchedByName, sameMappings, type MappingModel, type MappingRow } from './liveTvModel'

/** Rows shown at first and added by "Show more": each row holds a drop-down of every guide channel. */
const PAGE = 50

export type MappingTarget = { provider: ListingsProviderInfo; name: string; filter: 'all' | 'none' } | null

export function MappingDialog({ target, tuners, onClose }: { target: MappingTarget; tuners: readonly TunerHostInfo[]; onClose: () => void }) {
  const { t } = useTranslation()
  const save = useSaveMappings()
  return (
    <AdminDialog open={target != null} onClose={onClose} label={t('web_admin_livetv_map_title', { p1: target?.name ?? '' })} size="wide" busy={save.isPending} marker="admin-livetv-mapping">
      {target && <MappingLoader target={target} tuners={tuners} save={save} onClose={onClose} />}
    </AdminDialog>
  )
}

function MappingLoader({ target, tuners, save, onClose }: { target: NonNullable<MappingTarget>; tuners: readonly TunerHostInfo[]; save: ReturnType<typeof useSaveMappings>; onClose: () => void }) {
  const { t } = useTranslation()
  const options = useMappingOptions(target.provider.Id ?? null)
  const model = useMemo(() => (options.data ? mappingModel(options.data, tuners) : null), [options.data, tuners])
  if (!model || !options.data) {
    return (
      <div className={dialog.dialog}>
        <h2 className={dialog.title}>{t('web_admin_livetv_map_title', { p1: target.name })}</h2>
        {options.isError ? <BlockError onRetry={() => void options.refetch()} reason={t('web_admin_livetv_mapping_failed')} /> : <BlockLoading rows={4} />}
      </div>
    )
  }
  return <MappingForm target={target} tuners={tuners} model={model} serverMappings={options.data.Mappings ?? []} save={save} onClose={onClose} />
}

function MappingForm({
  target,
  tuners,
  model,
  serverMappings,
  save,
  onClose,
}: {
  target: NonNullable<MappingTarget>
  tuners: readonly TunerHostInfo[]
  model: MappingModel
  serverMappings: { Name?: string | null; Value?: string | null }[]
  save: ReturnType<typeof useSaveMappings>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<ReadonlyMap<string, string>>(model.initial)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<string>(target.filter)
  const [shown, setShown] = useState(PAGE)
  const [error, setError] = useState<string | null>(null)

  const rows = model.rows
  const opened = model.initial
  const withoutGuide = useMemo(() => filterMappingRows(rows, opened, '', 'none').length, [rows, opened])
  const visible = useMemo(() => filterMappingRows(rows, opened, query, filter), [rows, opened, query, filter])
  const tunerCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of rows) if (r.tunerId) counts.set(r.tunerId, (counts.get(r.tunerId) ?? 0) + 1)
    return counts
  }, [rows])
  const filterOptions: SelectOption[] = [
    { value: 'all', label: t('web_admin_livetv_filter_all', { p1: rows.length }) },
    { value: 'none', label: t('web_admin_livetv_filter_none', { p1: withoutGuide }) },
    ...(tunerCounts.size > 1 ? tuners.filter((x) => x.Id && tunerCounts.has(x.Id)).map((x) => ({ value: `tuner:${x.Id}`, label: t('web_admin_livetv_filter_tuner', { p1: x.FriendlyName || x.Url || '', p2: tunerCounts.get(x.Id as string) ?? 0 }) })) : []),
  ]
  // one list for every row (same object, so unchanged rows do not draw again); "No guide" only shows where nothing matches
  const guideOptions = useMemo<SelectOption[]>(() => model.guide.map((g) => ({ value: g.Id as string, label: g.Name ?? (g.Id as string) })), [model.guide])
  const withNone = useMemo<SelectOption[]>(() => [{ value: '', label: t('web_admin_livetv_no_guide') }, ...guideOptions], [guideOptions, t])
  const pick = useCallback((row: MappingRow, value: string) => setDraft((d) => chooseMapping(d, row, value)), [])
  const changed = !sameMappings(draft, model.initial)
  const matched = matchedByName(rows, draft)

  const submit = () => {
    if (!changed || !target.provider.Id) return
    setError(null)
    save.mutate(
      { providerId: target.provider.Id, mappings: mappingsToSave(serverMappings, rows, draft) },
      {
        onSuccess: () => {
          notice(t('web_admin_livetv_mapping_saved'))
          onClose()
        },
        onError: (e) => setError(describeAdminError(e)),
      },
    )
  }

  return (
    <form
      className={dialog.dialog}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      data-admin-livetv-mapping-form
    >
      <h2 className={dialog.title}>{t('web_admin_livetv_map_title', { p1: target.name })}</h2>
      <div className={styles.mapTools}>
        <span className={styles.search}>
          <span className={styles.searchIcon} aria-hidden="true">
            <LineIcon name="search" size={18} />
          </span>
          <TextInput
            value={query}
            onChange={(v) => {
              setQuery(v)
              setShown(PAGE)
            }}
            label={t('web_admin_livetv_search_channels', { count: rows.length })}
            placeholder={t('web_admin_livetv_search_channels', { count: rows.length })}
            width="full"
            className={styles.searchInput}
            name="search"
          />
        </span>
        <Select
          value={filter}
          onChange={(v) => {
            setFilter(v)
            setShown(PAGE)
          }}
          options={filterOptions}
          label={t('web_admin_livetv_filter')}
          width={220}
          name="mapping-filter"
        />
      </div>
      <div className={styles.mapTable} role="table" aria-label={t('web_admin_livetv_map_title', { p1: target.name })}>
        <div className={styles.mapHead} role="row">
          <span role="columnheader">{t('web_admin_livetv_col_number')}</span>
          <span role="columnheader">{t('web_admin_livetv_col_tuner')}</span>
          <span role="columnheader">{t('web_admin_livetv_col_guide')}</span>
        </div>
        {visible.length === 0 ? (
          <p className={styles.quiet}>{t('web_admin_livetv_no_rows')}</p>
        ) : (
          visible.slice(0, shown).map((r) => {
            const value = mappedValue(r, draft)
            return <MappingRowView key={r.id} row={r} value={value} options={r.auto == null || value === '' ? withNone : guideOptions} onPick={pick} />
          })
        )}
        {visible.length > shown && (
          <span>
            <AdminButton kind="text" onClick={() => setShown((n) => n + PAGE)} data-admin-livetv-more>
              {t('web_admin_livetv_show_more', { count: Math.min(PAGE, visible.length - shown) })}
            </AdminButton>
          </span>
        )}
      </div>
      <div className={styles.mapFoot}>
        <span className={styles.quiet} data-admin-livetv-matched>
          {t('web_admin_livetv_matched', { p1: matched, p2: rows.length })}
        </span>
        <AdminButton kind="text" onClick={() => setDraft(new Map())} disabled={draft.size === 0} data-admin-livetv-match-again>
          {t('web_admin_livetv_match_again')}
        </AdminButton>
      </div>
      {error && (
        <span className={dialog.error} role="alert">
          <LineIcon name="error" size={18} />
          {error}
        </span>
      )}
      <div className={dialog.buttons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose} disabled={save.isPending}>
          {t('web_admin_livetv_cancel')}
        </AdminButton>
        <AdminButton kind="primary" type="submit" disabled={!changed} loading={save.isPending} data-admin-livetv-mapping-save>
          {t('web_admin_livetv_save_mapping')}
        </AdminButton>
      </div>
    </form>
  )
}

const MappingRowView = memo(function MappingRowView({ row, value, options, onPick }: { row: MappingRow; value: string; options: readonly SelectOption[]; onPick: (row: MappingRow, value: string) => void }) {
  const { t } = useTranslation()
  return (
    <div className={styles.mapRow} role="row" data-admin-row data-admin-livetv-channel={row.number || row.name}>
      <span role="cell" className={styles.quiet}>
        {row.number}
      </span>
      <span role="cell" className={styles.channelName} dir="auto">
        {row.name}
      </span>
      <span role="cell" data-mapped={value !== '' || undefined}>
        <Select value={value} onChange={(v) => onPick(row, v)} options={options} label={t('web_admin_livetv_guide_for', { p1: row.name })} width={240} name="guide-channel" />
      </span>
    </div>
  )
})
