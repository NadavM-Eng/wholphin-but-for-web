// Maintenance › Logs (board M-Logs): the server's log files (newest four, then all), the slow-response warning (saved with the Save bar), and the transcode logs as a table with their kind, filtered by kind and shown thirty at a time; a file opens in the log viewer.
import type { LogFile, ServerConfiguration } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { nav } from '../../../app/nav'
import { useApi } from '../../../api/session'
import { useLogFiles } from '../api/maintenance'
import { saveServer, serverKeys, useServerConfig } from '../api/server'
import { describeAdminError } from '../api/useAdminMutation'
import { useDraft } from '../api/useDraft'
import { BlockEmpty, BlockError, BlockLoading } from '../overview/BlockStates'
import { useNow } from '../overview/useNow'
import { isForbiddenError } from '../shell/gate'
import { AdminButton } from '../ui/AdminButton'
import { AdminForbidden } from '../ui/AdminForbidden'
import { Badge } from '../ui/Badge'
import { adminBytes } from '../ui/bytes'
import { ColumnsMenu } from '../ui/ColumnsMenu'
import { DataTable, useDataTable, useSortedRows, type TableColumn } from '../ui/DataTable'
import { FormRow, SwitchRow } from '../ui/FormRow'
import { notice } from '../ui/notices'
import { NumberField } from '../ui/NumberField'
import { DashPage } from '../ui/PageBar'
import { Panel, PanelColumns } from '../ui/Panel'
import { SaveBar } from '../ui/SaveBar'
import { Select } from '../ui/Select'
import devices from '../devices/Devices.module.css'
import { transcodeLogInfo } from './logModel'
import { MaintenanceBar } from './MaintenanceBar'
import styles from './Maintenance.module.css'
import { whenText } from './maintenanceModel'

const SERVER_SHOWN = 4
const TRANSCODE_PAGE = 30
const FIRST_TRANSCODES = 6

interface FileRow {
  name: string
  size: number
  changed: number
  kind: string | null
  at: number | null
}

export default function LogsPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const api = useApi()
  const qc = useQueryClient()
  const files = useLogFiles()
  const config = useServerConfig()
  const draft = useDraft<ServerConfiguration>(config.data)
  const now = useNow()
  const go = useNavigate()
  const [allServer, setAllServer] = useState(false)
  const [kind, setKind] = useState('')
  const [shown, setShown] = useState(FIRST_TRANSCODES)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const rows = useMemo(
    () =>
      (files.data ?? []).map((f: LogFile): FileRow => {
        const info = transcodeLogInfo(f.Name ?? '')
        const changed = f.DateModified ? Date.parse(f.DateModified) : 0
        return { name: f.Name ?? '', size: f.Size ?? 0, changed, kind: info?.kind ?? null, at: info?.at ?? changed }
      }),
    [files.data],
  )
  const serverRows = rows.filter((r) => r.kind == null).sort((a, b) => b.changed - a.changed)
  const transcodes = rows.filter((r) => r.kind != null)
  const kinds = [...new Set(transcodes.map((r) => r.kind!))].sort()
  const filtered = kind ? transcodes.filter((r) => r.kind === kind) : transcodes

  const kindLabel = (k: string) => (k === 'Transcode' ? t('web_admin_maint_kind_transcode') : k === 'DirectStream' ? t('web_admin_maint_kind_direct') : k === 'Remux' ? t('web_admin_maint_kind_remux') : k)
  const time = useMemo(() => new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }), [lang])
  const fileLink = (r: FileRow) => (
    <Link to={nav.admin.logViewer(r.name)} className={`${styles.fileLink} ${styles.mono}`} dir="ltr" data-tip={r.name} data-tip-when="overflow" data-focusable data-admin-log-file={r.name}>
      {r.name}
    </Link>
  )
  const serverColumns = useMemo(
    (): TableColumn<FileRow>[] => [
      { id: 'file', header: t('web_admin_maint_col_file'), width: 300, sortValue: (r) => r.name, cell: fileLink },
      { id: 'changed', header: t('web_admin_maint_col_changed'), width: 160, sortValue: (r) => r.changed, firstDesc: true, cell: (r) => <span className={styles.muted}>{r.changed ? whenText(r.changed, now, lang, now - r.changed < 2 * 86_400_000 && new Date(r.changed).getDate() === new Date(now).getDate()) : '—'}</span> },
      { id: 'size', header: t('web_admin_maint_col_size'), width: 100, align: 'end', sortValue: (r) => r.size, cell: (r) => <span className={styles.muted}>{adminBytes(r.size, lang)}</span> },
    ],
    // fileLink follows the language
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, now, lang],
  )
  const transcodeColumns = useMemo(
    (): TableColumn<FileRow>[] => [
      { id: 'file', header: t('web_admin_maint_col_file'), width: 470, sortValue: (r) => r.name, cell: fileLink },
      { id: 'date', header: t('web_admin_maint_col_date'), width: 120, sortValue: (r) => r.at, firstDesc: true, cell: (r) => <span className={styles.muted}>{r.at ? whenText(r.at, now, lang, false) : '—'}</span> },
      { id: 'time', header: t('web_admin_maint_col_time'), width: 100, sortValue: (r) => (r.at ? new Date(r.at).getHours() * 60 + new Date(r.at).getMinutes() : null), cell: (r) => <span className={styles.muted}>{r.at ? time.format(r.at) : '—'}</span> },
      { id: 'kind', header: t('web_admin_maint_col_kind'), width: 150, sortValue: (r) => r.kind, cell: (r) => <Badge tone={r.kind === 'Transcode' ? 'warn' : 'neutral'}>{kindLabel(r.kind ?? '')}</Badge> },
      { id: 'size', header: t('web_admin_maint_col_size'), width: 100, align: 'end', sortValue: (r) => r.size, cell: (r) => <span className={styles.muted}>{adminBytes(r.size, lang)}</span> },
    ],
    // fileLink and kindLabel follow the language
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, now, lang, time],
  )
  const serverTable = useDataTable('server-logs', t('web_admin_maint_server_logs'), serverColumns, { id: 'changed', desc: true })
  const transcodeTable = useDataTable('transcode-logs', t('web_admin_maint_transcode_logs'), transcodeColumns, { id: 'date', desc: true })
  const serverSorted = useSortedRows(serverTable, serverRows)
  const transcodeSorted = useSortedRows(transcodeTable, filtered)

  if ((files.isError && isForbiddenError(files.error)) || (config.isError && isForbiddenError(config.error))) return <AdminForbidden />

  const c = draft.value
  const changedKeys = new Set(draft.changes.map((ch) => String(ch.path[0])))
  const thresholdBad = c?.EnableSlowResponseWarning !== false && (c?.SlowResponseThresholdMs ?? 500) < 1
  const save = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      await saveServer(api, draft.changes, [])
      await qc.invalidateQueries({ queryKey: serverKeys.config() })
      draft.reset()
      notice(t('web_admin_server_saved'))
    } catch (e) {
      setSaveError(describeAdminError(e))
    } finally {
      setSaving(false)
    }
  }
  const days = new Set(filtered.map((r) => (r.at ? new Date(r.at).toDateString() : ''))).size
  const rowOpen = (r: FileRow) => ({ 'data-admin-log-row': r.name, onClick: (e: React.MouseEvent) => !(e.target as Element).closest('a, button') && void go(nav.admin.logViewer(r.name)) })

  return (
    <DashPage name="logs">
      <MaintenanceBar />
      <PanelColumns
        start={
          <Panel name="server-logs" title={t('web_admin_maint_server_logs')} end={<ColumnsMenu table={serverTable} />}>
            {files.isError && !files.data ? (
              <BlockError onRetry={() => void files.refetch()} />
            ) : !files.data ? (
              <BlockLoading />
            ) : serverRows.length === 0 ? (
              <BlockEmpty text={t('web_admin_maint_no_logs')} />
            ) : (
              <div className={devices.tableBlock}>
                <DataTable table={serverTable} rows={allServer ? serverSorted : serverSorted.slice(0, SERVER_SHOWN)} rowKey={(r) => r.name} rowProps={rowOpen} />
                <div className={devices.footer}>
                  <span>{t('web_admin_maint_files_shown', { p1: Math.min(allServer ? serverRows.length : SERVER_SHOWN, serverRows.length), p2: serverRows.length })}</span>
                  {serverRows.length > SERVER_SHOWN && (
                    <AdminButton kind="text" onClick={() => setAllServer((v) => !v)} data-admin-more="server-logs">
                      {allServer ? t('web_admin_maint_show_fewer') : t('web_admin_maint_show_all', { count: serverRows.length })}
                    </AdminButton>
                  )}
                </div>
              </div>
            )}
          </Panel>
        }
        end={
          <Panel name="slow-responses" title={t('web_admin_maint_slow')}>
            {!c ? (
              <BlockLoading rows={2} />
            ) : (
              <div>
                <SwitchRow label={t('web_admin_maint_slow_warn')} checked={c.EnableSlowResponseWarning !== false} onChange={(v) => draft.set(['EnableSlowResponseWarning'], v)} changed={changedKeys.has('EnableSlowResponseWarning')} field="EnableSlowResponseWarning" />
                <FormRow label={t('web_admin_maint_slow_than')} changed={changedKeys.has('SlowResponseThresholdMs')} field="SlowResponseThresholdMs" error={thresholdBad ? t('web_admin_maint_slow_bad') : null}>
                  <NumberField value={c.SlowResponseThresholdMs ?? 500} onChange={(n) => draft.set(['SlowResponseThresholdMs'], n ?? 0)} label={t('web_admin_maint_slow_than')} min={1} integer unit="ms" disabled={c.EnableSlowResponseWarning === false} invalid={thresholdBad} />
                </FormRow>
              </div>
            )}
          </Panel>
        }
      />
      <Panel
        name="transcode-logs"
        title={t('web_admin_maint_transcode_logs')}
        end={
          <div className={devices.filters}>
            <Select value={kind} onChange={(v) => (setKind(v), setShown(FIRST_TRANSCODES))} options={[{ value: '', label: t('web_admin_maint_all_kinds') }, ...kinds.map((k) => ({ value: k, label: kindLabel(k) }))]} label={t('web_admin_maint_col_kind')} width={180} name="log-kind" />
            <ColumnsMenu table={transcodeTable} />
          </div>
        }
      >
        {!files.data ? (
          files.isError ? <BlockError onRetry={() => void files.refetch()} /> : <BlockLoading />
        ) : filtered.length === 0 ? (
          <BlockEmpty text={t('web_admin_maint_no_transcode_logs')} />
        ) : (
          <div className={devices.tableBlock}>
            <DataTable table={transcodeTable} rows={transcodeSorted.slice(0, shown)} rowKey={(r) => r.name} rowProps={rowOpen} />
            <div className={devices.footer}>
              <span>{t('web_admin_maint_transcodes_shown', { p1: Math.min(shown, filtered.length), p2: filtered.length, count: days })}</span>
              {shown < filtered.length && (
                <AdminButton kind="text" onClick={() => setShown((s) => s + TRANSCODE_PAGE)} data-admin-more="transcode-logs">
                  {t('web_admin_maint_show_more', { count: Math.min(TRANSCODE_PAGE, filtered.length - shown) })}
                </AdminButton>
              )}
            </div>
          </div>
        )}
      </Panel>
      <SaveBar
        busy={saving}
        error={saveError}
        dirty={draft.dirty}
        changeCount={changedKeys.size}
        names={[...changedKeys].map((k) => t(k === 'EnableSlowResponseWarning' ? 'web_admin_maint_change_slow_warn' : 'web_admin_maint_change_slow_than'))}
        saving={saving}
        invalidCount={thresholdBad ? 1 : 0}
        onSave={() => void save()}
        onDiscard={draft.reset}
        blocker={draft.blocker}
      />
    </DashPage>
  )
}
