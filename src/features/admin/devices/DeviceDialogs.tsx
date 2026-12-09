// The device dialogs: rename one device, and "Clean up old devices" (choose how long unused, see who loses which devices, remove them all at once).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { notice } from '../ui/notices'
import { AdminButton } from '../ui/AdminButton'
import { Avatar } from '../ui/Avatar'
import { Select } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import dialog from '../users/UserDialogs.module.css'
import { reportRemoval, useRemoveDevices, useRenameDevice } from './deviceMutations'
import styles from './Devices.module.css'
import { byPerson, CLEANUP_DAYS, cleanupCandidates, type DeviceRow } from './devicesModel'
import { AdminDialog } from '../ui/AdminDialog'

export function RenameDeviceDialog({ device, onClose }: { device: DeviceRow | null; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <AdminDialog open={device != null} onClose={onClose} label={t('web_admin_devices_rename_title', { p1: device?.name ?? '' })} size="normal">
      {device && <RenameForm device={device} onClose={onClose} />}
    </AdminDialog>
  )
}

function RenameForm({ device, onClose }: { device: DeviceRow; onClose: () => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState(device.name)
  const rename = useRenameDevice()
  return (
    <form
      className={dialog.dialog}
      onSubmit={(e) => {
        e.preventDefault()
        rename.mutate(
          { id: device.id, name },
          {
            onSuccess: () => {
              notice(t('web_admin_devices_renamed'))
              onClose()
            },
          },
        )
      }}
      data-admin-rename-device
    >
      <div className={dialog.titleRow}>
        <h2 className={dialog.title}>{t('web_admin_devices_rename_title', { p1: device.name })}</h2>
      </div>
      <label className={dialog.field}>
        <span className={dialog.label}>{t('web_admin_devices_rename_field')}</span>
        <TextInput value={name} onChange={setName} label={t('web_admin_devices_rename_field')} width="full" autoFocus maxLength={64} name="device-name" />
        <span className={dialog.help}>{t('web_admin_devices_rename_help')}</span>
      </label>
      <div className={dialog.buttons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_users_cancel')}
        </AdminButton>
        <AdminButton kind="primary" type="submit" disabled={rename.isPending} data-admin-rename-save>
          {t('web_admin_devices_rename')}
        </AdminButton>
      </div>
    </form>
  )
}

export function CleanDevicesDialog({ open, rows, now, onClose }: { open: boolean; rows: readonly DeviceRow[]; now: number; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    // the same head as every destructive question: the red warning sign and a question (audit F20)
    <AdminDialog open={open} onClose={onClose} title={t('web_admin_devices_clean_question')} icon="danger" size="form">
      {open && <CleanForm rows={rows} now={now} onClose={onClose} />}
    </AdminDialog>
  )
}

function CleanForm({ rows, now, onClose }: { rows: readonly DeviceRow[]; now: number; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const [days, setDays] = useState(90)
  const remove = useRemoveDevices()
  const gone = cleanupCandidates(rows, days, now)
  const people = byPerson(gone)
  const date = (ms: number) => (ms ? new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric' }).format(ms) : '–')
  return (
    <div className={styles.cleanBody} data-admin-clean-devices>
      <div className={styles.cleanRow}>
        <span>{t('web_admin_devices_clean_unused')}</span>
        <Select value={String(days)} onChange={(v) => setDays(Number(v))} options={CLEANUP_DAYS.map((d) => ({ value: String(d), label: t('web_admin_devices_days', { count: d }) }))} label={t('web_admin_devices_clean_unused')} width={150} name="clean-days" />
      </div>
      <p className={styles.cleanCount} aria-live="polite">
        {gone.length === 0 ? t('web_admin_devices_clean_none') : t('web_admin_devices_clean_count', { count: gone.length, p1: t('web_admin_devices_people', { count: people.length }) })}
      </p>
      {gone.length > 0 && (
        <ul className={styles.cleanList}>
          {people.map((g) => (
            <li key={g.userId ?? 'none'} className={styles.cleanPerson}>
              <Avatar name={g.userName ?? '?'} id={g.userId ?? 'none'} size={28} />
              <span className={styles.strong} dir="auto">
                {g.userName ?? t('web_admin_devices_who_unknown')}
              </span>
              <span className={styles.muted} dir="auto">
                {g.devices.length === 1
                  ? `${g.devices[0]?.name} · ${date(g.devices[0]?.lastUsed ?? 0)}`
                  : t('web_admin_devices_clean_several', { count: g.devices.length, p1: date(g.last) })}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className={dialog.help}>{t('web_admin_devices_clean_help')}</p>
      <div className={dialog.buttons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_users_cancel')}
        </AdminButton>
        <AdminButton
          kind="danger"
          disabled={gone.length === 0 || remove.isPending}
          onClick={() =>
            remove.mutate(
              gone.map((r) => r.id),
              {
                // on a partial failure the dialog stays open on what is left (the list has refreshed)
                onSuccess: (result) => {
                  if (reportRemoval(result, t('web_admin_devices_removed_many', { count: result.removed }))) onClose()
                },
              },
            )
          }
          data-admin-clean-confirm
        >
          {t('web_admin_devices_remove_many', { count: gone.length })}
        </AdminButton>
      </div>
    </div>
  )
}
