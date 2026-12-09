// The Tuners panel of the Live TV page (board L-LiveTv): one row per tuner (name, kind, address, channels, Online / Not answering), Edit and Remove on hover, focus or always on touch; "Add tuner" in the head.
import type { NameIdPair, TunerHostInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { useTranslation } from 'react-i18next'
import { AdminButton } from '../ui/AdminButton'
import { Badge } from '../ui/Badge'
import { LineIcon } from '../ui/LineIcon'
import { Panel } from '../ui/Panel'
import { rowMenuKeys, useRowContextMenu, type RowMenuItem } from '../ui/RowMenu'
import { EmptyBlock } from './EmptyBlock'
import { LIVETV_ICONS } from './livetvIcons'
import styles from './LiveTv.module.css'
import { channelIdPrefix, tunerAddress, type TunerRow } from './liveTvModel'
import { useTunerKind } from './useTunerKind'

export function TunerRows({ rows, types, onAdd, onEdit, onRemove }: { rows: readonly TunerRow[]; types: readonly NameIdPair[]; onAdd: () => void; onEdit: (t: TunerHostInfo) => void; onRemove: (t: TunerHostInfo) => void }) {
  const { t } = useTranslation()
  const kind = useTunerKind()
  const prefixes = rows.map((r) => channelIdPrefix(r.tuner))
  // right-click (or the Menu key) and F2 / Delete on a row: the same actions as its buttons
  const context = useRowContextMenu(t('web_admin_livetv_tuner_menu'))
  const items = (x: TunerHostInfo): RowMenuItem[] => [
    { id: 'edit', label: t('web_admin_livetv_edit'), icon: 'edit', shortcut: 'F2', run: () => onEdit(x) },
    { id: 'remove', label: t('web_admin_livetv_remove'), icon: 'trash', shortcut: 'Del', danger: true, run: () => onRemove(x) },
  ]
  return (
    <Panel
      id="livetv-tuners"
      name="tuners"
      title={t('web_admin_livetv_tuners')}
      end={
        <AdminButton kind="text" onClick={onAdd} className={styles.headAction} data-admin-livetv-add-tuner>
          <LineIcon name="plus" />
          {t('web_admin_livetv_add_tuner')}
        </AdminButton>
      }
    >
      {rows.length === 0 ? (
        <EmptyBlock icon={LIVETV_ICONS.tv} title={t('web_admin_livetv_no_tuner')} text={t('web_admin_livetv_no_tuner_text')} />
      ) : (
        <ul className={styles.rows}>
          {rows.map((r, i) => {
            const x = r.tuner
            const name = x.FriendlyName || kind(x.Type, types)
            const shared = prefixes[i] != null && prefixes.filter((p) => p === prefixes[i]).length > 1
            return (
              <li key={x.Id ?? i} className={`${styles.row} ${styles.tunerRow}`} data-admin-row data-admin-livetv-tuner={x.Id} onContextMenu={(e) => context.open(e, items(x))} onKeyDown={(e) => rowMenuKeys(e, items(x))}>
                <button type="button" className={styles.rowName} onClick={() => onEdit(x)} data-focusable data-tip={name} data-tip-when="overflow" dir="auto">
                  {name}
                </button>
                <span className={styles.quietCell}>{kind(x.Type, types)}</span>
                <span className={styles.mono} dir="ltr" data-tip={tunerAddress(x)} data-tip-when="overflow">
                  {tunerAddress(x)}
                </span>
                <span className={styles.quietCell} data-admin-livetv-channels>
                  {r.channels != null && r.channels > 0 ? t('web_admin_livetv_channels', { count: r.channels }) : '–'}
                </span>
                <span className={styles.stateCell}>
                  {r.state === 'online' ? (
                    <span data-tip={shared ? t('web_admin_livetv_state_shared_tip') : undefined}>
                      <Badge tone="ok">{t('web_admin_livetv_state_online')}</Badge>
                    </span>
                  ) : r.state === 'silent' ? (
                    <span data-tip={t('web_admin_livetv_state_silent_tip')}>
                      <Badge tone="err">{t('web_admin_livetv_state_silent')}</Badge>
                    </span>
                  ) : r.state === 'checking' ? (
                    <span className={styles.quiet}>{t('web_admin_livetv_state_checking')}</span>
                  ) : (
                    <span className={styles.quiet} data-tip={t('web_admin_livetv_state_unknown_tip')} tabIndex={0}>
                      —
                    </span>
                  )}
                  <span className={styles.rowActions}>
                    <button type="button" className={styles.rowAction} onClick={() => onEdit(x)} data-focusable data-admin-livetv-action="edit">
                      {t('web_admin_livetv_edit')}
                    </button>
                    <button type="button" className={`${styles.rowAction} ${styles.danger}`} onClick={() => onRemove(x)} data-focusable data-admin-livetv-action="remove">
                      {t('web_admin_livetv_remove')}
                    </button>
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {context.menu}
    </Panel>
  )
}
