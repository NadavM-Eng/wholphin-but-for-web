// The Guide providers panel of the Live TV page (board L-LiveTv): one row per provider (name, kind, file or lineup, which tuners and how many channels are mapped), Map channels and Remove on hover; under them the channels without a guide with "Map them".
import type { ListingsProviderInfo, TunerHostInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { useTranslation } from 'react-i18next'
import { AdminButton } from '../ui/AdminButton'
import { LineIcon } from '../ui/LineIcon'
import { Panel } from '../ui/Panel'
import { rowMenuKeys, useRowContextMenu, type RowMenuItem } from '../ui/RowMenu'
import { EmptyBlock } from './EmptyBlock'
import { LIVETV_ICONS } from './livetvIcons'
import styles from './LiveTv.module.css'
import { PROVIDER_SD, sameType, unguidedIsWarning, type LiveTvSummary, type ProviderRow } from './liveTvModel'

export type ProviderRowsProps = {
  rows: readonly ProviderRow[]
  tuners: readonly TunerHostInfo[]
  summary: LiveTvSummary
  canAdd: boolean
  nameOf: (p: ListingsProviderInfo) => string
  onAdd: () => void
  onEdit: (p: ListingsProviderInfo) => void
  onMap: (p: ListingsProviderInfo) => void
  onMapUnguided: (p: ListingsProviderInfo) => void
  onRemove: (p: ListingsProviderInfo) => void
}

export function ProviderRows({ rows, tuners, summary, canAdd, nameOf, onAdd, onEdit, onMap, onMapUnguided, onRemove }: ProviderRowsProps) {
  const { t } = useTranslation()
  const scope = (p: ListingsProviderInfo) => {
    if (p.EnableAllTuners) return t('web_admin_livetv_all_tuners')
    const names = tuners.filter((x) => x.Id && (p.EnabledTuners ?? []).includes(x.Id)).map((x) => x.FriendlyName || x.Url || '')
    return names.length > 0 ? names.join(', ') : t('web_admin_livetv_no_tuners_chosen')
  }
  const context = useRowContextMenu(t('web_admin_livetv_provider_menu'))
  const items = (p: ListingsProviderInfo): RowMenuItem[] => [
    { id: 'edit', label: t('web_admin_livetv_edit'), icon: 'edit', shortcut: 'F2', run: () => onEdit(p) },
    { id: 'map', label: t('web_admin_livetv_map_channels'), icon: 'display', run: () => onMap(p) },
    { id: 'remove', label: t('web_admin_livetv_remove'), icon: 'trash', shortcut: 'Del', danger: true, run: () => onRemove(p) },
  ]
  const mapIn = rows.find((r) => r.provider.Id === summary.mapIn)?.provider
  const warn = unguidedIsWarning(summary.withoutGuide, summary.readChannels)
  return (
    <Panel
      id="livetv-providers"
      name="providers"
      title={t('web_admin_livetv_providers')}
      end={
        <AdminButton kind="text" onClick={onAdd} disabled={!canAdd} className={styles.headAction} data-admin-livetv-add-provider>
          <LineIcon name="plus" />
          {t('web_admin_livetv_add_provider')}
        </AdminButton>
      }
    >
      {rows.length === 0 ? (
        <EmptyBlock icon={LIVETV_ICONS.cal} title={t('web_admin_livetv_no_provider')} text={t('web_admin_livetv_no_provider_text')} />
      ) : (
        <ul className={styles.rows}>
          {rows.map((r, i) => {
            const p = r.provider
            const sd = sameType(p.Type, PROVIDER_SD)
            const source = sd ? [p.ListingsId, p.Country, p.ZipCode].filter(Boolean).join(' · ') : (p.Path ?? '')
            const info = r.failed ? t('web_admin_livetv_provider_failed') : r.mapped == null ? '…' : t('web_admin_livetv_mapped', { count: r.mapped })
            return (
              <li key={p.Id ?? i} className={`${styles.row} ${styles.providerRow}`} data-admin-row data-admin-livetv-provider={p.Id} onContextMenu={(e) => context.open(e, items(p))} onKeyDown={(e) => rowMenuKeys(e, items(p))}>
                <button type="button" className={styles.rowName} onClick={() => onEdit(p)} data-focusable data-tip={nameOf(p)} data-tip-when="overflow" dir="auto">
                  {nameOf(p)}
                </button>
                <span className={styles.quietCell}>{t(sd ? 'web_admin_livetv_kind_sd' : 'web_admin_livetv_kind_xmltv')}</span>
                <span className={styles.mono} dir="ltr" data-tip={source} data-tip-when="overflow">
                  {source}
                </span>
                <span className={styles.stateCell}>
                  <span className={r.failed ? styles.errorText : styles.quietCell} data-admin-livetv-mapped>
                    {scope(p)} · {info}
                  </span>
                  <span className={styles.rowActions}>
                    <button type="button" className={styles.rowAction} onClick={() => onMap(p)} data-focusable data-admin-livetv-action="map">
                      {t('web_admin_livetv_map_channels')}
                    </button>
                    <button type="button" className={`${styles.rowAction} ${styles.danger}`} onClick={() => onRemove(p)} data-focusable data-admin-livetv-action="remove">
                      {t('web_admin_livetv_remove')}
                    </button>
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {summary.withoutGuide > 0 && mapIn && (
        <p className={warn ? styles.unguidedWarn : styles.unguided} data-admin-livetv-unguided={warn ? 'warn' : 'info'}>
          <LineIcon name={warn ? 'warn' : 'info'} size={18} />
          <span>{t('web_admin_livetv_without_guide', { count: summary.withoutGuide })}</span>
          <button type="button" className={styles.inlineLink} onClick={() => onMapUnguided(mapIn)} data-focusable data-admin-livetv-map-them>
            {t('web_admin_livetv_map_them')}
          </button>
        </p>
      )}
      {context.menu}
    </Panel>
  )
}
