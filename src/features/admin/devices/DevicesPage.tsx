// Devices and activity › Devices (boards P-Devices, P-CleanDevices): four tiles, one flat table of every device sorted by last use with search, person and app filters, rename and remove on each row, "Clean up old devices", and signing out every other device.
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { nav } from '../../../app/nav'
import { notice } from '../ui/notices'
import { getDeviceId } from '../../../api/session'
import { AdminConfirm } from '../ui/AdminConfirm'
import { useDeviceList } from '../api/activity'
import { useSessions } from '../api/queries'
import { useStatsUsers } from '../api/statsQueries'
import { BlockEmpty, BlockError, BlockLoading } from '../overview/BlockStates'
import { normaliseId, shortNumber } from '../overview/statsModel'
import { useNow } from '../overview/useNow'
import { isForbiddenError } from '../shell/gate'
import { AdminButton } from '../ui/AdminButton'
import { adminWhen } from '../ui/adminWhen'
import { AdminForbidden } from '../ui/AdminForbidden'
import { Avatar } from '../ui/Avatar'
import { DangerStrip } from '../ui/DangerStrip'
import { LineIcon } from '../ui/LineIcon'
import { DashPage } from '../ui/PageBar'
import { Panel } from '../ui/Panel'
import { Select } from '../ui/Select'
import { StatTile, StatTiles, TileIcon } from '../ui/StatTile'
import { ColumnsMenu } from '../ui/ColumnsMenu'
import { DataTable, useDataTable, useSortedRows, type TableColumn } from '../ui/DataTable'
import { RowMenu, rowMenuKeys, useRowContextMenu, type RowMenuItem } from '../ui/RowMenu'
import { TextInput } from '../ui/TextInput'
import { CleanDevicesDialog, RenameDeviceDialog } from './DeviceDialogs'
import { removeDeviceBody, reportRemoval, useRemoveDevices } from './deviceMutations'
import styles from './Devices.module.css'
import { DevicesBar } from './DevicesBar'
import { byShow, filterDevices, isRecent, isStale, peopleOnDevice, readDeviceShow, STALE_DAYS, toDeviceRows, type DeviceRow, type DeviceShow } from './devicesModel'

/** Rows shown at first and added by "Show more". */
const DEVICES_PAGE = 30

export default function DevicesPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const devices = useDeviceList()
  const sessions = useSessions()
  const users = useStatsUsers()
  const now = useNow()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(DEVICES_PAGE)
  const [renaming, setRenaming] = useState<DeviceRow | null>(null)
  const [removing, setRemoving] = useState<DeviceRow | null>(null)
  const [cleaning, setCleaning] = useState(false)
  const [signOutAll, setSignOutAll] = useState(false)
  const remove = useRemoveDevices()
  const own = getDeviceId()
  const go = useNavigate()
  const context = useRowContextMenu(t('web_admin_devices_row_menu'))
  /** The row's actions, in its ⋮ menu and on a right-click (K-Popups). */
  const menuItems = useCallback(
    (r: DeviceRow): RowMenuItem[] => [
      { id: 'open', label: t('web_admin_devices_menu_open', { p1: r.name }), icon: 'open', shortcut: 'Enter', run: () => void go(nav.admin.device(r.id)) },
      ...(r.own ? [] : [{ id: 'rename', label: t('web_admin_devices_rename'), icon: 'edit' as const, shortcut: 'F2', run: () => setRenaming(r) }]),
      {
        id: 'copy',
        label: t('web_admin_devices_menu_copy_id'),
        icon: 'copy',
        run: () =>
          void navigator.clipboard.writeText(r.id).then(
            () => notice(t('web_admin_devices_id_copied')),
            () => notice(t('web_admin_server_copy_failed'), { kind: 'error' }),
          ),
      },
      ...(r.own ? [] : [{ id: 'remove', label: t('web_admin_devices_menu_remove'), icon: 'trash' as const, shortcut: 'Del', danger: true, run: () => setRemoving(r) }]),
    ],
    [t, go],
  )
  const userId = normaliseId(params.get('user'))
  const app = params.get('app') || null

  const rows = useMemo(() => toDeviceRows(devices.data ?? [], sessions.data, own), [devices.data, sessions.data, own])
  const show = readDeviceShow(params.get('show'))
  const list = useMemo(() => byShow(filterDevices(rows, query, userId, app), show, now), [rows, query, userId, app, show, now])
  const apps = useMemo(() => [...new Set(rows.map((r) => r.app).filter(Boolean))].sort(), [rows])
  const columns = useMemo((): TableColumn<DeviceRow>[] => {
    const ago = (ms: number) => lastUsed(ms, now, lang)
    return [
      {
        id: 'device',
        header: t('web_admin_devices_col_device'),
        width: 220,
        sortValue: (r) => r.name,
        cell: (r) => (
          <Link to={nav.admin.device(r.id)} className={styles.devLink} aria-label={t('web_admin_devices_open', { p1: r.name })} data-focusable dir="auto">
            {r.name}
          </Link>
        ),
      },
      { id: 'app', header: t('web_admin_devices_col_app'), width: 200, sortValue: (r) => r.app, cell: (r) => <span className={styles.muted}>{r.app}</span> },
      { id: 'version', header: t('web_admin_devices_col_version'), width: 110, sortValue: (r) => r.version, cell: (r) => <span className={styles.muted}>{r.version}</span> },
      {
        id: 'person',
        header: t('web_admin_devices_col_person'),
        width: 180,
        sortValue: (r) => r.userName,
        cell: (r) =>
          r.userName ? (
            <span className={styles.person}>
              <Avatar name={r.userName} id={r.userId ?? r.userName} size={24} />
              <span dir="auto">{r.userName}</span>
            </span>
          ) : null,
      },
      {
        id: 'used',
        header: t('web_admin_devices_col_last_used'),
        width: 160,
        firstDesc: true,
        // in use now sorts as the newest
        sortValue: (r) => (r.active ? Number.MAX_SAFE_INTEGER : r.lastUsed || null),
        cell: (r) =>
          r.active ? (
            <span className={styles.active}>
              <span className={styles.activeDot} aria-hidden="true" />
              {t('web_admin_devices_active_now')}
            </span>
          ) : (
            <span className={isStale(r, now) ? styles.stale : styles.muted}>{ago(r.lastUsed)}</span>
          ),
      },
      { id: 'id', header: t('web_admin_devices_col_id'), width: 220, hidden: true, sortValue: (r) => r.id, cell: (r) => <span className={styles.mono}>{r.id}</span> },
      {
        id: 'actions',
        header: '',
        width: 210,
        fixed: true,
        align: 'end',
        cell: (r) =>
          r.own ? (
            <span className={styles.rowActions}>
              <span className={styles.muted}>{t('web_admin_devices_this_device')}</span>
              <RowMenu items={menuItems(r)} label={t('web_admin_devices_row_menu_for', { p1: r.name })} />
            </span>
          ) : (
            <span className={styles.rowActions}>
              <button type="button" className={styles.rowAction} onClick={() => setRenaming(r)} data-focusable data-admin-device-action="rename">
                {t('web_admin_devices_rename')}
              </button>
              <button type="button" className={`${styles.rowAction} ${styles.danger}`} onClick={() => setRemoving(r)} data-focusable data-admin-device-action="remove">
                {t('web_admin_devices_remove')}
              </button>
              <RowMenu items={menuItems(r)} label={t('web_admin_devices_row_menu_for', { p1: r.name })} />
            </span>
          ),
      },
    ]
  }, [t, now, lang, menuItems])
  const table = useDataTable('devices', t('web_admin_devices_all'), columns, { id: 'used', desc: true })
  const sortedList = useSortedRows(table, list)
  const setParam = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev)
        if (value) out.set(key, value)
        else out.delete(key)
        return out
      },
      { replace: true },
    )

  if (devices.isError && isForbiddenError(devices.error)) {
    return (
      <DashPage name="devices">
        <DevicesBar />
        <AdminForbidden />
      </DashPage>
    )
  }

  const has = !!devices.data
  const num = (n: number) => (has ? shortNumber(n, lang) : '–')
  const active = rows.filter((r) => r.active).length
  const recent = rows.filter((r) => isRecent(r, now)).length
  // the tiles filter the list, as on Users; the same tile again shows everything
  const tile = (s: DeviceShow) => ({
    onClick: () => {
      setParam('show', s === 'all' || s === show ? null : s)
      setShown(DEVICES_PAGE)
    },
    pressed: show === s,
  })
  const stale = rows.filter((r) => isStale(r, now)).length
  const others = rows.filter((r) => !r.own)

  return (
    <DashPage name="devices">
      <DevicesBar
        end={
          <AdminButton kind="text" onClick={() => setCleaning(true)} data-admin-action="clean-devices">
            <LineIcon name="trash" />
            {t('web_admin_devices_clean_title')}
          </AdminButton>
        }
      />
      <StatTiles label={t('web_admin_devices_tiles')}>
        <StatTile name="devices" icon={<TileIcon>{ICONS.devices}</TileIcon>} value={num(rows.length)} caption={t('web_admin_devices_tile_devices')} {...tile('all')} />
        <StatTile name="active" icon={<TileIcon>{ICONS.play}</TileIcon>} value={num(active)} caption={t('web_admin_devices_tile_active')} {...tile('active')} />
        <StatTile name="recent" icon={<TileIcon>{ICONS.clock}</TileIcon>} value={num(recent)} caption={t('web_admin_devices_tile_recent')} {...tile('recent')} />
        <StatTile name="stale" icon={<TileIcon>{ICONS.blocked}</TileIcon>} value={num(stale)} caption={t('web_admin_devices_tile_stale', { count: STALE_DAYS })} {...tile('stale')} />
      </StatTiles>
      <Panel
        name="devices"
        title={t('web_admin_devices_all')}
        end={
          <div className={styles.filters} role="group" aria-label={t('web_admin_devices_filters')}>
            <span className={styles.search}>
              <LineIcon name="search" className={styles.searchIcon} />
              <TextInput
                value={query}
                onChange={(v) => {
                  setQuery(v)
                  setShown(DEVICES_PAGE)
                }}
                label={t('web_admin_devices_search')}
                placeholder={t('web_admin_devices_search')}
                width={220}
                className={styles.searchInput}
                name="search"
              />
            </span>
            <Select
              value={userId ?? ''}
              onChange={(v) => setParam('user', v || null)}
              options={[{ value: '', label: t('web_admin_devices_people_plain') }, ...(users.data ?? []).map((u) => ({ value: u.id, label: u.name }))]}
              label={t('web_admin_devices_person')}
              width={200}
              name="person"
            />
            <Select value={app ?? ''} onChange={(v) => setParam('app', v || null)} options={[{ value: '', label: t('web_admin_devices_apps_all') }, ...apps.map((a) => ({ value: a, label: a }))]} label={t('web_admin_devices_app')} width={200} name="app" />
            <ColumnsMenu table={table} />
          </div>
        }
      >
        {devices.isError && !devices.data ? (
          <BlockError onRetry={() => void devices.refetch()} />
        ) : !devices.data ? (
          <BlockLoading />
        ) : list.length === 0 ? (
          <BlockEmpty text={t('web_admin_devices_none_match_devices')} icon="search" />
        ) : (
          <div className={styles.tableBlock}>
            <DataTable table={table} rows={sortedList.slice(0, shown)} rowKey={(r) => `${r.id}|${r.userId ?? ''}`} rowProps={(r) => ({ 'data-admin-device': r.id, onContextMenu: (e) => context.open(e, menuItems(r)), onKeyDown: (e) => rowMenuKeys(e, menuItems(r)) })} rowMenu={(r) => ({ items: menuItems(r), label: t('web_admin_devices_row_menu_for', { p1: r.name }) })} />
            {context.menu}
            <div className={styles.footer}>
              <span>{t('web_admin_devices_shown', { p1: Math.min(shown, list.length), p2: list.length })}</span>
              {shown < list.length && (
                <AdminButton kind="text" onClick={() => setShown((s) => s + DEVICES_PAGE)} data-admin-more="devices">
                  {t('web_admin_devices_more', { count: Math.min(DEVICES_PAGE, list.length - shown) })}
                </AdminButton>
              )}
            </div>
          </div>
        )}
      </Panel>
      <DangerStrip
        name="sign-out-others"
        title={t('web_admin_devices_sign_out_title')}
        body={t('web_admin_devices_sign_out_body')}
        action={t('web_admin_devices_sign_out_action')}
        onAction={() => setSignOutAll(true)}
        disabled={others.length === 0}
        disabledReason={t('web_admin_devices_sign_out_none')}
      />
      <RenameDeviceDialog device={renaming} onClose={() => setRenaming(null)} />
      <CleanDevicesDialog open={cleaning} rows={rows} now={now} onClose={() => setCleaning(false)} />
      <AdminConfirm
        open={removing != null}
        tone="danger"
        title={t('web_admin_devices_remove_title', { p1: removing?.name ?? '' })}
        body={removing ? removeDeviceBody(removing.name, peopleOnDevice(rows, removing.id), i18n.language) : ''}
        cancelLabel={t('web_admin_users_cancel')}
        confirmLabel={t('web_admin_devices_remove_device')}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const r = removing
          setRemoving(null)
          if (r) remove.mutate([r.id], { onSuccess: (result) => reportRemoval(result, t('web_admin_devices_removed', { p1: r.name })) })
        }}
      />
      <AdminConfirm
        open={signOutAll}
        tone="danger"
        title={t('web_admin_devices_sign_out_confirm_title', { count: others.length })}
        body={t('web_admin_devices_sign_out_confirm_body', { count: others.length, p1: new Set(others.map((o) => o.userId ?? o.userName ?? o.id)).size })}
        cancelLabel={t('web_admin_users_cancel')}
        confirmLabel={t('web_admin_devices_sign_out_confirm', { count: others.length })}
        onCancel={() => setSignOutAll(false)}
        onConfirm={() => {
          setSignOutAll(false)
          remove.mutate(
            others.map((r) => r.id),
            { onSuccess: (result) => reportRemoval(result, t('web_admin_devices_removed_many', { count: result.removed })) },
          )
        }}
      />
    </DashPage>
  )
}

/** When a device was last used, in the admin's one way of saying when (ui/adminWhen). */
export function lastUsed(ms: number, now: number, lang: string): string {
  return adminWhen(ms, now, lang)
}

const ICONS = {
  devices: (
    <>
      <rect x="2" y="4" width="15" height="11" rx="1.5" />
      <path d="M6 19h7M9.5 15v4" />
      <rect x="17" y="9" width="5" height="10" rx="1" />
    </>
  ),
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
  blocked: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.6 5.6l12.8 12.8" />
    </>
  ),
}
