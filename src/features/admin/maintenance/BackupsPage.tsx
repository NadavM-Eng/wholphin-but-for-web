// Maintenance › Backups (board M-Backups): make a backup (the database always; metadata, subtitles and trickplay when ticked, with the free space said), the backups as a table with Details and Restore… (typed confirmation; the server replaces its data and restarts), and the red note about restoring.
import type { BackupManifestDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { dispatchPower } from '../api/liveStore'
import { useBackupDetails, useBackups, useCreateBackup, useRestoreBackup } from '../api/maintenance'
import { useStorage } from '../api/queries'
import { BlockEmpty, BlockError, BlockLoading } from '../overview/BlockStates'
import { isForbiddenError } from '../shell/gate'
import { AdminButton } from '../ui/AdminButton'
import { AdminConfirm } from '../ui/AdminConfirm'
import { AdminDialog } from '../ui/AdminDialog'
import { AdminForbidden } from '../ui/AdminForbidden'
import { adminBytes } from '../ui/bytes'
import { CheckBox } from '../ui/CheckBox'
import { ColumnsMenu } from '../ui/ColumnsMenu'
import { DataTable, useDataTable, useSortedRows, type TableColumn } from '../ui/DataTable'
import { FormRow, RowValue } from '../ui/FormRow'
import { LineIcon } from '../ui/LineIcon'
import { closeNotice, notice } from '../ui/notices'
import { DashPage } from '../ui/PageBar'
import { Panel } from '../ui/Panel'
import devices from '../devices/Devices.module.css'
import { MaintenanceBar } from './MaintenanceBar'
import styles from './Maintenance.module.css'

interface BackupRow {
  path: string
  made: number
  parts: string[]
  version: string
}

const toRow = (b: BackupManifestDto): BackupRow => ({
  path: b.Path ?? '',
  made: b.DateCreated ? Date.parse(b.DateCreated) : 0,
  parts: ['Database', ...(b.Options?.Metadata ? ['Metadata'] : []), ...(b.Options?.Subtitles ? ['Subtitles'] : []), ...(b.Options?.Trickplay ? ['Trickplay'] : [])],
  version: b.ServerVersion ?? '',
})

export default function BackupsPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const backups = useBackups()
  const storage = useStorage()
  const create = useCreateBackup()
  const restore = useRestoreBackup()
  const [opts, setOpts] = useState({ Metadata: true, Subtitles: true, Trickplay: false })
  const [details, setDetails] = useState<string | null>(null)
  const [restoring, setRestoring] = useState<BackupRow | null>(null)
  const manifest = useBackupDetails(details)

  const made = useMemo(() => new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), [lang])
  const partsText = (parts: readonly string[]) => {
    const words = parts.map((p) => t(`web_admin_maint_part_${p.toLowerCase()}`).toLocaleLowerCase(lang))
    return words.map((w, i) => (i === 0 ? w.charAt(0).toLocaleUpperCase(lang) + w.slice(1) : w)).join(', ')
  }
  const rows = useMemo(() => (backups.data ?? []).map(toRow), [backups.data])
  const columns = useMemo(
    (): TableColumn<BackupRow>[] => [
      { id: 'made', header: t('web_admin_maint_col_made'), width: 200, sortValue: (r) => r.made, firstDesc: true, cell: (r) => <span className={styles.strong}>{r.made ? made.format(r.made) : '–'}</span> },
      { id: 'contains', header: t('web_admin_maint_col_contains'), width: 320, sortValue: (r) => r.parts.length, cell: (r) => <span>{`${partsText(r.parts)}${r.version ? ` · ${r.version}` : ''}`}</span> },
      {
        id: 'file',
        header: t('web_admin_maint_col_file'),
        width: 360,
        sortValue: (r) => r.path,
        cell: (r) => (
          <span className={`${styles.mono} ${styles.ellipsis}`} dir="ltr" data-tip={r.path} data-tip-when="overflow">
            {r.path}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '',
        width: 190,
        fixed: true,
        align: 'end',
        cell: (r) => (
          <span className={devices.rowActions}>
            <button type="button" className={devices.rowAction} onClick={() => setDetails(r.path)} data-focusable data-admin-backup-action="details">
              {t('web_admin_maint_details')}
            </button>
            <button type="button" className={`${devices.rowAction} ${devices.danger}`} onClick={() => setRestoring(r)} data-focusable data-admin-backup-action="restore">
              {t('web_admin_maint_restore')}
            </button>
          </span>
        ),
      },
    ],
    // partsText follows the language
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, made, lang],
  )
  const table = useDataTable('backups', t('web_admin_maint_tab_backups'), columns, { id: 'made', desc: true })
  const sorted = useSortedRows(table, rows)

  if (backups.isError && isForbiddenError(backups.error)) return <AdminForbidden />

  const free = storage.data?.ProgramDataFolder?.FreeSpace
  const startBackup = () => {
    const working = notice(t('web_admin_maint_backup_running'), { kind: 'working' })
    create.mutate(opts, {
      onSuccess: () => notice(t('web_admin_maint_backup_made'), { replace: working }),
      onError: () => closeNotice(working),
    })
  }

  return (
    <DashPage name="backups">
      <MaintenanceBar />
      <Panel
        name="create-backup"
        title={t('web_admin_maint_create_title')}
        end={
          <AdminButton kind="text" onClick={startBackup} loading={create.isPending} data-admin-action="create-backup">
            <LineIcon name="plus" />
            {t('web_admin_maint_create')}
          </AdminButton>
        }
      >
        <div className={styles.parts} role="group" aria-label={t('web_admin_maint_create_title')}>
          <CheckBox checked disabled onChange={() => {}} marker="database">
            {t('web_admin_maint_part_database')}
          </CheckBox>
          {(['Metadata', 'Subtitles', 'Trickplay'] as const).map((k) => (
            <CheckBox key={k} checked={opts[k]} onChange={(v) => setOpts((o) => ({ ...o, [k]: v }))} disabled={create.isPending} marker={k.toLowerCase()}>
              {t(`web_admin_maint_part_${k.toLowerCase()}`)}
            </CheckBox>
          ))}
        </div>
        <p className={styles.help}>{free != null ? t('web_admin_maint_create_help_free', { p1: adminBytes(free, lang) }) : t('web_admin_maint_create_help')}</p>
      </Panel>
      <Panel name="backups" title={t('web_admin_maint_backups')} end={<div className={devices.filters}><span className={styles.muted}>{t('web_admin_maint_backup_count', { count: rows.length })}</span><ColumnsMenu table={table} /></div>}>
        {backups.isError && !backups.data ? (
          <BlockError onRetry={() => void backups.refetch()} />
        ) : !backups.data ? (
          <BlockLoading />
        ) : rows.length === 0 ? (
          <BlockEmpty text={t('web_admin_maint_no_backups')} hint={t('web_admin_maint_no_backups_hint')} />
        ) : (
          <div className={devices.tableBlock}>
            <DataTable table={table} rows={sorted} rowKey={(r) => r.path} rowProps={(r) => ({ 'data-admin-backup': r.path })} />
          </div>
        )}
      </Panel>
      <div className={styles.dangerNote} role="note">
        <LineIcon name="warn" size={18} />
        <span>
          <strong>{t('web_admin_maint_restore_note_title')}</strong>
          <span className={styles.dangerNoteText}>{t('web_admin_maint_restore_note')}</span>
        </span>
      </div>

      <AdminDialog
        open={details != null}
        onClose={() => setDetails(null)}
        title={t('web_admin_maint_backup_details')}
        icon="info"
        marker="admin-backup-details"
        buttons={
          <AdminButton kind="primary" onClick={() => setDetails(null)}>
            {t('web_admin_close')}
          </AdminButton>
        }
      >
        {manifest.isError ? (
          <BlockError onRetry={() => void manifest.refetch()} />
        ) : !manifest.data ? (
          <BlockLoading rows={2} />
        ) : (
          <div>
            <FormRow label={t('web_admin_maint_col_made')}>
              <RowValue>{manifest.data.DateCreated ? made.format(Date.parse(manifest.data.DateCreated)) : '–'}</RowValue>
            </FormRow>
            <FormRow label={t('web_admin_maint_col_contains')}>
              <RowValue>{partsText(toRow(manifest.data).parts)}</RowValue>
            </FormRow>
            <FormRow label={t('web_admin_maint_server_version')}>
              <RowValue>{manifest.data.ServerVersion ?? '–'}</RowValue>
            </FormRow>
            <FormRow label={t('web_admin_maint_engine_version')}>
              <RowValue>{manifest.data.BackupEngineVersion ?? '–'}</RowValue>
            </FormRow>
            <FormRow label={t('web_admin_maint_col_file')}>
              <code className={`${styles.mono} ${styles.wrap}`} dir="ltr">
                {manifest.data.Path}
              </code>
            </FormRow>
          </div>
        )}
      </AdminDialog>
      <AdminConfirm
        open={restoring != null}
        tone="danger"
        title={t('web_admin_maint_restore_title', { p1: restoring ? made.format(restoring.made) : '' })}
        body={t('web_admin_maint_restore_body')}
        cancelLabel={t('web_admin_api_cancel')}
        confirmLabel={t('web_admin_maint_restore_confirm')}
        typedConfirm={{ phrase: t('web_admin_maint_restore_phrase'), label: t('web_admin_maint_restore_type', { p1: t('web_admin_maint_restore_phrase') }) }}
        busy={restore.isPending}
        onCancel={() => setRestoring(null)}
        onConfirm={() => {
          const r = restoring
          if (!r) return
          restore.mutate(r.path, {
            onSuccess: () => {
              setRestoring(null)
              dispatchPower({ type: 'set', state: 'restarting', at: Date.now() })
            },
          })
        }}
        marker="admin-restore-backup"
      />
    </DashPage>
  )
}
