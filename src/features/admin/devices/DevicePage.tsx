// One device (board P-Device): its plays and time watched in 30 days, who used it, its name (renamed here), app and last use, its recent plays, and removing it.
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { nav } from '../../../app/nav'
import { notice } from '../ui/notices'
import { getDeviceId } from '../../../api/session'
import { AdminConfirm } from '../ui/AdminConfirm'
import { useActivityEvents, useDeviceList, useItemDetails } from '../api/activity'
import { useSessions } from '../api/queries'
import { useStatsUsers } from '../api/statsQueries'
import { BlockError, BlockLoading } from '../overview/BlockStates'
import { shortNumber } from '../overview/statsModel'
import { useNow } from '../overview/useNow'
import { AdminButton } from '../ui/AdminButton'
import { BarList } from '../ui/BarList'
import { DangerStrip } from '../ui/DangerStrip'
import { FormRow, RowValue } from '../ui/FormRow'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelGrid, PanelNote } from '../ui/Panel'
import { StatTile, StatTiles, TileIcon } from '../ui/StatTile'
import { ColumnsMenu } from '../ui/ColumnsMenu'
import { DataTable, useDataTable, useSortedRows } from '../ui/DataTable'
import { ALL_PEOPLE } from '../ui/peopleChoice'
import { TextInput } from '../ui/TextInput'
import { deviceKey, filterEvents } from './activityModel'
import { useRemoveDevices, useRenameDevice } from './deviceMutations'
import styles from './Devices.module.css'
import { lastUsed } from './DevicesPage'
import { toDeviceRows } from './devicesModel'
import { DEVICE_TABLE, useActivityColumns, type RowContext } from './activityColumns'
import { activitySearch } from './useActivityParams'

/** Plays listed under "Recent activity". */
const RECENT_ROWS = 8

export default function DevicePage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { deviceId = '' } = useParams()
  const navigate = useNavigate()
  const devices = useDeviceList()
  const sessions = useSessions()
  const users = useStatsUsers()
  const load = useActivityEvents(30)
  const now = useNow()
  const rename = useRenameDevice()
  const remove = useRemoveDevices()
  const [name, setName] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const own = getDeviceId()

  const raw = devices.data?.find((d) => d.Id === deviceId)
  const row = raw ? toDeviceRows([raw], sessions.data, own)[0] : undefined
  const key = raw ? deviceKey(raw.Name, raw.AppName) : null
  const events = load.data?.events
  const plays = key && events ? filterEvents(events, { people: ALL_PEOPLE, device: key, kind: 'play' }) : []
  const names = useMemo(() => new Map((users.data ?? []).map((u) => [u.id, u.name])), [users.data])
  const recent = plays.slice(0, RECENT_ROWS)
  const details = useItemDetails(recent.map((e) => e.itemId).filter((x): x is string => !!x))
  const plugin = load.data?.source === 'plugin'
  const ctx = useMemo<RowContext>(() => ({ details: details.data, names, deviceIds: new Map(), playing: new Map(), lang, days: 30, now }), [details.data, names, lang, now])
  const columns = useActivityColumns(ctx, DEVICE_TABLE)
  const table = useDataTable('device-activity', t('web_admin_devices_recent'), columns, { id: 'date', desc: true })
  const recentSorted = useSortedRows(table, recent)

  if (devices.isError && !devices.data) return <BlockError onRetry={() => void devices.refetch()} />
  if (!devices.data) return <BlockLoading />
  if (!raw || !row) {
    return (
      <DashPage name="device">
        <PageBar title={t('web_admin_devices_not_found_title')} parent={{ label: t('web_admin_devices_tab_devices'), to: nav.admin.devices() }} />
        <PanelNote>{t('web_admin_devices_not_found')}</PanelNote>
      </DashPage>
    )
  }

  const byUser = new Map<string, number>()
  for (const e of plays) if (e.userId) byUser.set(e.userId, (byUser.get(e.userId) ?? 0) + 1)
  const who = [...byUser.entries()].sort((a, b) => b[1] - a[1]).map(([id, value]) => ({ key: id, label: names.get(id) ?? '…', value }))
  const seconds = plays.reduce((s, e) => s + (e.seconds ?? 0), 0)
  const num = (n: number) => shortNumber(n, lang)
  const draft = name ?? row.name
  const sub = [raw.AppVersion ? `${raw.AppName} ${raw.AppVersion}` : raw.AppName, row.userName].filter(Boolean).join(' · ')

  return (
    <DashPage name="device">
      <PageBar title={<bdi dir="auto">{row.name}</bdi>} parent={{ label: t('web_admin_devices_tab_devices'), to: nav.admin.devices() }} sub={sub} />
      <StatTiles label={t('web_admin_devices_tiles')}>
        <StatTile name="plays" tone="purple" icon={<TileIcon>{ICONS.play}</TileIcon>} value={load.data && plugin ? num(plays.length) : '–'} caption={t('web_admin_devices_tile_plays', { p1: t('web_admin_devices_in_period', { count: 30 }) })} />
        <StatTile name="watched" tone="blue" icon={<TileIcon>{ICONS.clock}</TileIcon>} value={load.data && plugin ? t('web_admin_devices_hours', { p1: num(Math.round(seconds / 3600)) }) : '–'} caption={t('web_admin_devices_tile_watched', { p1: t('web_admin_devices_in_period', { count: 30 }) })} />
        <StatTile name="last-used" tone="olive" icon={<TileIcon>{ICONS.signin}</TileIcon>} value={row.active ? t('web_admin_devices_now') : lastUsed(row.lastUsed, now, lang)} caption={t('web_admin_devices_tile_last_used')} />
        <StatTile name="people" tone="grey" icon={<TileIcon>{ICONS.people}</TileIcon>} value={plugin ? num(who.length) : '–'} caption={t('web_admin_devices_tile_people')} />
      </StatTiles>
      <PanelGrid>
        <Panel name="device" span={8} title={t('web_admin_devices_this_device_panel')}>
          <div>
            <FormRow label={t('web_admin_devices_name')} field="device-name">
              <TextInput value={draft} onChange={setName} label={t('web_admin_devices_name')} width={240} maxLength={64} name="device-name" />
              <AdminButton
                kind="text"
                disabled={draft.trim() === row.name || rename.isPending}
                onClick={() => rename.mutate({ id: row.id, name: draft }, { onSuccess: () => (setName(null), notice(t('web_admin_devices_renamed'))) })}
                data-admin-rename-save
              >
                {t('web_admin_devices_rename')}
              </AdminButton>
            </FormRow>
            <FormRow label={t('web_admin_devices_col_app')} field="app">
              <RowValue>{raw.AppVersion ? `${raw.AppName} ${raw.AppVersion}` : raw.AppName}</RowValue>
            </FormRow>
            <FormRow label={t('web_admin_devices_last_person')} field="last-person">
              <RowValue>{row.userName ?? '–'}</RowValue>
            </FormRow>
            <FormRow label={t('web_admin_devices_col_last_used')} field="last-used">
              <RowValue>{row.active ? <span className={styles.active}>{t('web_admin_devices_active_now')}</span> : lastUsed(row.lastUsed, now, lang)}</RowValue>
            </FormRow>
          </div>
        </Panel>
        <Panel name="who" span={4} title={t('web_admin_devices_who_used')} end={<span className={styles.muted}>{t('web_admin_devices_tile_plays', { p1: t('web_admin_devices_in_period', { count: 30 }) })}</span>}>
          {!load.data ? <BlockLoading /> : !plugin ? <PanelNote>{t('web_admin_devices_needs_plugin')}</PanelNote> : who.length === 0 ? <PanelNote>{t('web_admin_devices_no_plays')}</PanelNote> : <BarList items={who} label={t('web_admin_devices_who_used')} />}
        </Panel>
      </PanelGrid>
      <Panel
        name="recent"
        title={t('web_admin_devices_recent')}
        end={
          <span className={styles.filters}>
            <span className={styles.muted}>{t('web_admin_devices_period_days', { count: 30 })}</span>
            {plugin && recent.length > 0 && <ColumnsMenu table={table} />}
          </span>
        }
      >
        {!load.data ? (
          <BlockLoading />
        ) : !plugin ? (
          <PanelNote>{t('web_admin_devices_needs_plugin')}</PanelNote>
        ) : recent.length === 0 ? (
          <PanelNote>{t('web_admin_devices_no_plays')}</PanelNote>
        ) : (
          <div className={styles.tableBlock}>
            <DataTable table={table} rows={recentSorted} rowKey={(e) => e.key} rowProps={(e) => ({ 'data-admin-log-row': e.kind })} />
            <AdminButton kind="text" to={`${nav.admin.activity()}${activitySearch({ deviceId: row.id, days: 30 })}`} className={styles.allLink} data-admin-device-activity>
              {t('web_admin_devices_all_activity')}
            </AdminButton>
          </div>
        )}
      </Panel>
      <DangerStrip
        name="remove-device"
        title={t('web_admin_devices_remove_strip_title')}
        body={row.userName ? t('web_admin_devices_remove_body_person', { p1: row.name, p2: row.userName }) : t('web_admin_devices_remove_body', { p1: row.name })}
        action={t('web_admin_devices_remove_device')}
        onAction={() => setRemoving(true)}
        disabled={row.own}
        disabledReason={t('web_admin_devices_remove_own')}
      />
      <AdminConfirm
        open={removing}
        tone="danger"
        title={t('web_admin_devices_remove_title', { p1: row.name })}
        body={row.userName ? t('web_admin_devices_remove_body_person', { p1: row.name, p2: row.userName }) : t('web_admin_devices_remove_body', { p1: row.name })}
        cancelLabel={t('web_admin_users_cancel')}
        confirmLabel={t('web_admin_devices_remove')}
        onCancel={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false)
          remove.mutate([row.id], {
            onSuccess: () => {
              notice(t('web_admin_devices_removed', { p1: row.name }))
              navigate(nav.admin.devices())
            },
          })
        }}
      />
    </DashPage>
  )
}

const ICONS = {
  play: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8.5l5 3.5-5 3.5z" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  signin: <path d="M10 7l5 5-5 5M15 12H3M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5" />,
  people: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.6 3.2-6 6.5-6s5.9 2.4 6.5 6" />
      <path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4c2 .9 3.2 2.9 3.5 5.6" />
    </>
  ),
}
