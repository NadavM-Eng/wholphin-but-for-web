// The admin Server page (design D, board P-Server): General, Branding and About beside Paths and storage and API keys, the restart and shut-down strips, and one draft for the configuration and branding with the Save/Discard bar.
import type { BrandingOptionsDto, ServerConfiguration } from '@jellyfin/sdk/lib/generated-client/models'
import { useIsMutating, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from '../../../app/toast'
import { useApi } from '../../../api/session'
import { adminBytes } from '../ui/bytes'
import { Switch } from '../../../ui/inputs/Switch'
import { ConfirmDialog } from '../../../ui/overlays/ConfirmDialog'
import { Dialog } from '../../../ui/overlays/Dialog'
import { toNowPlayingRows } from '../api/nowPlaying'
import { useSessions, useStorage, useSystemInfo } from '../api/queries'
import { saveServer, serverKeys, useBranding, useCreateApiKey, useFolderFetchers, useLanguages, useRevokeApiKey, useServerConfig, useApiKeys, useSplash } from '../api/server'
import { POWER_MUTATION_KEY, useRestartServer, useShutdownServer } from '../api/serverActions'
import { describeAdminError } from '../api/useAdminMutation'
import { useDraft } from '../api/useDraft'
import { BlockError, BlockLoading } from '../overview/BlockStates'
import { isForbiddenError } from '../shell/gate'
import { AdminButton } from '../ui/AdminButton'
import { AdminForbidden } from '../ui/AdminForbidden'
import { DangerStrip } from '../ui/DangerStrip'
import { FolderBrowser } from '../ui/FolderBrowser'
import { FormRow, RowAction, RowValue, SwitchRow } from '../ui/FormRow'
import { LineIcon } from '../ui/LineIcon'
import { ADMIN_NOTICE_MS } from '../ui/notice'
import { NumberField } from '../ui/NumberField'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelColumns, PanelNote } from '../ui/Panel'
import { ProgressBar2 } from '../ui/ProgressBar2'
import { SaveBar } from '../ui/SaveBar'
import { Select } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import styles from './Server.module.css'
import { countCssRules, maskKey, serverDisks } from './serverModel'

interface ServerDraft {
  config: ServerConfiguration
  branding: BrandingOptionsDto
}

export default function ServerPage() {
  const { t, i18n } = useTranslation()
  const api = useApi()
  const qc = useQueryClient()
  const info = useSystemInfo()
  const config = useServerConfig()
  const branding = useBranding()
  const languages = useLanguages()
  const storage = useStorage()
  const keys = useApiKeys()
  const sessions = useSessions()
  const splash = useSplash()
  const createKey = useCreateApiKey()
  const revokeKey = useRevokeApiKey()
  const restart = useRestartServer()
  const shutdown = useShutdownServer()
  const powerBusy = useIsMutating({ mutationKey: POWER_MUTATION_KEY }) > 0
  const folders = useFolderFetchers()
  const splashRef = useRef<HTMLInputElement>(null)
  const [saving, setSaving] = useState(false)
  const [dialog, setDialog] = useState<null | 'css' | 'cache' | 'metadata' | 'newKey' | 'restart' | 'shutdown' | 'removeSplash'>(null)
  const [revoking, setRevoking] = useState<{ key: string; app: string } | null>(null)
  const [revealed, setRevealed] = useState<string | null>(null)

  const serverValue = useMemo((): ServerDraft | undefined => (config.data && branding.data ? { config: config.data, branding: branding.data } : undefined), [config.data, branding.data])
  const draft = useDraft<ServerDraft>(serverValue)

  if ([config, branding].some((q) => q.isError && isForbiddenError(q.error))) {
    return (
      <DashPage name="server">
        <PageBar title={t('web_admin_server_title')} />
        <AdminForbidden />
      </DashPage>
    )
  }

  const sub = info.data ? [info.data.ServerName, `Jellyfin ${info.data.Version ?? ''}`, [info.data.OperatingSystemDisplayName ?? info.data.OperatingSystem, info.data.SystemArchitecture].filter(Boolean).join(' ')].filter(Boolean).join(' · ') : undefined
  const bar = <PageBar title={t('web_admin_server_title')} sub={sub} />

  if (!serverValue) {
    return (
      <DashPage name="server">
        {bar}
        {config.isError || branding.isError ? <BlockError onRetry={() => void Promise.all([config.refetch(), branding.refetch()])} /> : <BlockLoading />}
      </DashPage>
    )
  }

  const c = draft.value.config
  const b = draft.value.branding
  const changedKeys = new Set(draft.changes.map((ch) => String(ch.path[1])))
  const changed = (k: string) => changedKeys.has(k)
  const setC = <K extends keyof ServerConfiguration>(k: K, v: ServerConfiguration[K]) => draft.set(['config', k], v)
  const setB = <K extends keyof BrandingOptionsDto>(k: K, v: BrandingOptionsDto[K]) => draft.set(['branding', k], v)
  const bytes = (n: number) => adminBytes(n, i18n.language)
  const disks = serverDisks(storage.data)
  const playing = toNowPlayingRows(sessions.data).length
  const cssRules = countCssRules(b.CustomCss)
  const langOptions = [...(languages.data ?? []).map((l) => ({ value: l.Value ?? '', label: l.Name ?? l.Value ?? '' }))]
  if (c.UICulture && !langOptions.some((o) => o.value === c.UICulture)) langOptions.push({ value: c.UICulture, label: c.UICulture })

  const save = async () => {
    setSaving(true)
    try {
      const cfg = draft.changes.filter((ch) => ch.path[0] === 'config').map((ch) => ({ path: ch.path.slice(1), value: ch.value }))
      const br = draft.changes.filter((ch) => ch.path[0] === 'branding').map((ch) => ({ path: ch.path.slice(1), value: ch.value }))
      await saveServer(api, cfg, br)
      await Promise.all([
        qc.invalidateQueries({ queryKey: serverKeys.config() }),
        qc.invalidateQueries({ queryKey: serverKeys.branding() }),
        qc.invalidateQueries({ queryKey: serverKeys.languages() }),
        info.refetch(),
      ])
      draft.reset()
      toast(t('web_admin_server_saved'), { durationMs: ADMIN_NOTICE_MS })
    } catch (e) {
      toast(t('web_admin_kit_save_failed', { p1: describeAdminError(e) }), { long: true })
    } finally {
      setSaving(false)
    }
  }

  const copy = async (key: string) => {
    try {
      await navigator.clipboard.writeText(key)
      toast(t('web_admin_server_copied'), { durationMs: ADMIN_NOTICE_MS })
    } catch {
      toast(t('web_admin_server_copy_failed'), { durationMs: ADMIN_NOTICE_MS })
    }
  }

  const pathRow = (k: 'CachePath' | 'MetadataPath', labelKey: string, which: 'cache' | 'metadata') => (
    <FormRow label={t(labelKey)} changed={changed(k)} field={k}>
      <TextInput value={c[k] ?? ''} onChange={(x) => setC(k, x)} label={t(labelKey)} width={220} mono placeholder={t('web_admin_server_path_default')} />
      <RowAction onClick={() => setDialog(which)} name={`browse-${which}`}>
        {t('web_admin_server_browse')}
      </RowAction>
    </FormRow>
  )

  return (
    <DashPage name="server">
      {bar}
      <PanelColumns
        start={
          <>
            <Panel name="general" title={t('web_admin_server_general')}>
              <div>
                <FormRow label={t('web_admin_server_name')} changed={changed('ServerName')} field="ServerName">
                  <TextInput value={c.ServerName ?? ''} onChange={(x) => setC('ServerName', x)} label={t('web_admin_server_name')} width={240} maxLength={64} placeholder={info.data?.ServerName ?? undefined} />
                </FormRow>
                <FormRow label={t('web_admin_server_language')} changed={changed('UICulture')} field="UICulture">
                  <Select value={c.UICulture ?? ''} onChange={(x) => setC('UICulture', x)} options={langOptions} label={t('web_admin_server_language')} width={260} />
                </FormRow>
                <SwitchRow label={t('web_admin_server_quick_connect')} checked={c.QuickConnectAvailable === true} onChange={(x) => setC('QuickConnectAvailable', x)} changed={changed('QuickConnectAvailable')} field="QuickConnectAvailable" />
                <FormRow label={t('web_admin_server_scan_fanout')} help={t('web_admin_server_auto_help')} changed={changed('LibraryScanFanoutConcurrency')} field="LibraryScanFanoutConcurrency">
                  <NumberField value={c.LibraryScanFanoutConcurrency ?? 0} onChange={(n) => setC('LibraryScanFanoutConcurrency', n ?? 0)} label={t('web_admin_server_scan_fanout')} min={0} max={64} integer width={160} placeholder={t('web_admin_server_auto')} />
                </FormRow>
                <FormRow label={t('web_admin_server_image_encoding')} help={t('web_admin_server_auto_help')} changed={changed('ParallelImageEncodingLimit')} field="ParallelImageEncodingLimit">
                  <NumberField value={c.ParallelImageEncodingLimit ?? 0} onChange={(n) => setC('ParallelImageEncodingLimit', n ?? 0)} label={t('web_admin_server_image_encoding')} min={0} max={64} integer width={160} placeholder={t('web_admin_server_auto')} />
                </FormRow>
              </div>
            </Panel>
            <Panel name="branding" title={t('web_admin_server_branding')}>
              <div>
                <FormRow label={t('web_admin_server_splash')} changed={changed('SplashscreenEnabled')} field="SplashscreenEnabled">
                  <Switch label={t('web_admin_server_splash')} checked={b.SplashscreenEnabled === true} onChange={(x) => setB('SplashscreenEnabled', x)} />
                  <RowAction onClick={() => splashRef.current?.click()} disabled={splash.upload.isPending} name="replace-splash">
                    {t('web_admin_server_replace')}
                  </RowAction>
                  <RowAction onClick={() => setDialog('removeSplash')} disabled={splash.remove.isPending} danger name="remove-splash">
                    {t('web_admin_server_remove')}
                  </RowAction>
                  <input
                    ref={splashRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (f) splash.upload.mutate(f, { onSuccess: () => toast(t('web_admin_server_splash_saved'), { durationMs: ADMIN_NOTICE_MS }) })
                    }}
                  />
                </FormRow>
                <FormRow label={t('web_admin_server_disclaimer')} changed={changed('LoginDisclaimer')} field="LoginDisclaimer">
                  <TextInput value={b.LoginDisclaimer ?? ''} onChange={(x) => setB('LoginDisclaimer', x)} label={t('web_admin_server_disclaimer')} width={300} maxLength={500} />
                </FormRow>
                <FormRow label={t('web_admin_server_css')} changed={changed('CustomCss')} field="CustomCss">
                  <RowValue>{cssRules === 0 ? t('web_admin_server_css_none') : t('web_admin_server_css_rules', { count: cssRules })}</RowValue>
                  <RowAction onClick={() => setDialog('css')} name="edit-css">
                    {t('web_admin_server_edit')}
                  </RowAction>
                </FormRow>
              </div>
            </Panel>
            <Panel name="about" title={t('web_admin_server_about')}>
              <div>
                <FormRow label={t('web_admin_server_jellyfin')}>
                  <span dir="ltr">{info.data?.Version ?? '–'}</span>
                </FormRow>
                <FormRow label={t('web_admin_server_client')}>
                  <span dir="ltr">{__APP_VERSION__}</span>
                </FormRow>
                <FormRow label={t('web_admin_server_os')}>
                  <span dir="ltr">{[info.data?.OperatingSystemDisplayName ?? info.data?.OperatingSystem, info.data?.SystemArchitecture].filter(Boolean).join(' · ') || '–'}</span>
                </FormRow>
              </div>
            </Panel>
          </>
        }
        end={
          <>
            <Panel name="paths" title={t('web_admin_server_paths')}>
              <div>
                {pathRow('CachePath', 'web_admin_server_cache_path', 'cache')}
                {pathRow('MetadataPath', 'web_admin_server_metadata_path', 'metadata')}
                <FormRow label={t('web_admin_server_disks')} />
                {storage.isError && !storage.data ? (
                  <BlockError onRetry={() => void storage.refetch()} />
                ) : !storage.data ? (
                  <BlockLoading />
                ) : disks.length === 0 ? (
                  <PanelNote>{t('web_admin_server_no_disks')}</PanelNote>
                ) : (
                  <ul className={styles.disks}>
                    {disks.map((d, i) => (
                      <li key={d.key} className={styles.disk} data-admin-disk>
                        <span className={styles.diskHead}>
                          <span>
                            <span className={styles.diskName}>{t('web_admin_server_disk', { p1: i + 1 })}</span>
                            <span className={styles.muted}> · {t('web_admin_server_disk_of', { p1: bytes(d.usedBytes), p2: bytes(d.totalBytes) })}</span>
                          </span>
                          <span className={d.percent >= 90 ? styles.full : undefined}>{Math.round(d.percent)}%</span>
                        </span>
                        <ProgressBar2 value={d.percent} tone={d.percent >= 90 ? 'error' : 'accent'} label={t('web_admin_server_disk_label', { p1: i + 1 })} />
                        <span className={styles.muted}>{[...d.roles.map((r) => t(`web_admin_server_role_${r}`)), ...d.libraries].join(', ')}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Panel>
            <Panel
              name="api-keys"
              title={t('web_admin_server_api_keys')}
              end={
                <AdminButton kind="text" onClick={() => setDialog('newKey')} className={styles.headAction} data-admin-action="new-key">
                  <LineIcon name="plus" />
                  {t('web_admin_server_new_key')}
                </AdminButton>
              }
            >
              {keys.isError && !keys.data ? (
                <BlockError onRetry={() => void keys.refetch()} />
              ) : !keys.data ? (
                <BlockLoading />
              ) : keys.data.length === 0 ? (
                <PanelNote>{t('web_admin_server_no_keys')}</PanelNote>
              ) : (
                <div>
                  {keys.data.map((k) => {
                    const token = k.AccessToken ?? ''
                    const app = k.AppName ?? '–'
                    const shown = revealed === token
                    return (
                      <FormRow key={token} label={app} field="api-key">
                        <code className={styles.key} data-admin-key-text>
                          {shown ? token : maskKey(token)}
                        </code>
                        <RowAction onClick={() => setRevealed(shown ? null : token)} name="reveal">
                          {t(shown ? 'web_admin_server_hide' : 'web_admin_server_reveal')}
                        </RowAction>
                        <RowAction onClick={() => void copy(token)} name="copy">
                          {t('web_admin_server_copy')}
                        </RowAction>
                        <RowAction danger onClick={() => setRevoking({ key: token, app })} name="revoke">
                          {t('web_admin_server_revoke')}
                        </RowAction>
                      </FormRow>
                    )
                  })}
                </div>
              )}
            </Panel>
          </>
        }
      />
      <DangerStrip
        name="restart"
        title={t('web_admin_server_restart_title')}
        body={playing > 0 ? t('web_admin_server_restart_body', { count: playing }) : t('web_admin_server_restart_body_none')}
        action={t('web_admin_api_restart')}
        onAction={() => setDialog('restart')}
        disabled={powerBusy}
      />
      <DangerStrip name="shutdown" title={t('web_admin_server_shutdown_title')} body={t('web_admin_server_shutdown_body')} action={t('web_admin_shell_qa_shutdown_confirm')} onAction={() => setDialog('shutdown')} disabled={powerBusy} />

      <SaveBar
        dirty={draft.dirty}
        changeCount={changedKeys.size}
        names={[...changedKeys].map((k) => t(`web_admin_server_change_${k}`, { defaultValue: k }))}
        saving={saving}
        onSave={() => void save()}
        onDiscard={draft.reset}
        blocker={draft.blocker}
      />

      <ConfirmDialog
        open={dialog === 'restart'}
        tone="danger"
        title={t('web_admin_api_restart_confirm_title')}
        body={t('web_admin_api_restart_confirm_body')}
        cancelLabel={t('web_admin_api_cancel')}
        confirmLabel={t('web_admin_api_restart')}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null)
          restart.mutate()
        }}
      />
      <ConfirmDialog
        open={dialog === 'shutdown'}
        tone="danger"
        title={t('web_admin_shell_qa_shutdown_title')}
        body={t('web_admin_shell_qa_shutdown_body')}
        cancelLabel={t('web_admin_api_cancel')}
        confirmLabel={t('web_admin_shell_qa_shutdown_confirm')}
        typedConfirm={{ phrase: t('web_admin_shell_qa_shutdown_phrase'), label: t('web_admin_shell_qa_shutdown_field') }}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null)
          shutdown.mutate()
        }}
      />
      <ConfirmDialog
        open={dialog === 'removeSplash'}
        tone="danger"
        title={t('web_admin_server_remove_splash_title')}
        body={t('web_admin_server_remove_splash_body')}
        cancelLabel={t('web_admin_server_cancel')}
        confirmLabel={t('web_admin_server_remove')}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null)
          splash.remove.mutate(undefined, { onSuccess: () => toast(t('web_admin_server_splash_removed'), { durationMs: ADMIN_NOTICE_MS }) })
        }}
      />
      <ConfirmDialog
        open={revoking != null}
        tone="danger"
        title={t('web_admin_server_revoke_title', { p1: revoking?.app ?? '' })}
        body={t('web_admin_server_revoke_body')}
        cancelLabel={t('web_admin_server_cancel')}
        confirmLabel={t('web_admin_server_revoke')}
        onCancel={() => setRevoking(null)}
        onConfirm={() => {
          const key = revoking?.key
          setRevoking(null)
          if (key) revokeKey.mutate(key, { onSuccess: () => toast(t('web_admin_server_revoked'), { durationMs: ADMIN_NOTICE_MS }) })
        }}
      />
      <CssDialog open={dialog === 'css'} value={b.CustomCss ?? ''} onClose={() => setDialog(null)} onDone={(css) => {
          setB('CustomCss', css)
          setDialog(null)
        }} />
      <NewKeyDialog
        open={dialog === 'newKey'}
        busy={createKey.isPending}
        onClose={() => setDialog(null)}
        onCreate={(app) =>
          createKey.mutate(app, {
            onSuccess: () => {
              setDialog(null)
              toast(t('web_admin_server_created'), { durationMs: ADMIN_NOTICE_MS })
            },
          })
        }
      />
      <Dialog open={dialog === 'cache' || dialog === 'metadata'} onClose={() => setDialog(null)} variant="basic" elevation={1} label={t('web_admin_server_choose_folder')}>
        {(dialog === 'cache' || dialog === 'metadata') && (
          <div className={styles.dialog}>
            <h2 className={styles.dialogTitle}>{t('web_admin_server_choose_folder')}</h2>
            <FolderBrowser
              fetchDirectory={folders.fetchDirectory}
              fetchDrives={folders.fetchDrives}
              initialPath={(dialog === 'cache' ? c.CachePath : c.MetadataPath) ?? ''}
              actionLabel={t('web_admin_server_choose_folder')}
              onPick={(path) => {
                setC(dialog === 'cache' ? 'CachePath' : 'MetadataPath', path)
                setDialog(null)
              }}
            />
          </div>
        )}
      </Dialog>
    </DashPage>
  )
}

function CssDialog({ open, value, onClose, onDone }: { open: boolean; value: string; onClose: () => void; onDone: (css: string) => void }) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onClose={onClose} variant="basic" elevation={1} label={t('web_admin_server_css_title')}>
      {open && <CssForm value={value} onClose={onClose} onDone={onDone} />}
    </Dialog>
  )
}

function CssForm({ value, onClose, onDone }: { value: string; onClose: () => void; onDone: (css: string) => void }) {
  const { t } = useTranslation()
  const [text, setText] = useState(value)
  return (
    <div className={styles.dialog} data-admin-css>
      <h2 className={styles.dialogTitle}>{t('web_admin_server_css_title')}</h2>
      <p className={styles.help}>{t('web_admin_server_css_help')}</p>
      <textarea className={styles.textarea} value={text} onChange={(e) => setText(e.target.value)} rows={12} spellCheck={false} aria-label={t('web_admin_server_css_title')} dir="ltr" />
      <div className={styles.buttons}>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_server_cancel')}
        </AdminButton>
        <AdminButton kind="primary" onClick={() => onDone(text)}>
          {t('web_admin_server_done')}
        </AdminButton>
      </div>
    </div>
  )
}

function NewKeyDialog({ open, busy, onClose, onCreate }: { open: boolean; busy: boolean; onClose: () => void; onCreate: (app: string) => void }) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onClose={onClose} variant="basic" elevation={1} label={t('web_admin_server_new_key_title')}>
      {open && <NewKeyForm busy={busy} onClose={onClose} onCreate={onCreate} />}
    </Dialog>
  )
}

function NewKeyForm({ busy, onClose, onCreate }: { busy: boolean; onClose: () => void; onCreate: (app: string) => void }) {
  const { t } = useTranslation()
  const [app, setApp] = useState('')
  return (
    <form
      className={styles.dialog}
      onSubmit={(e) => {
        e.preventDefault()
        if (app.trim() && !busy) onCreate(app.trim())
      }}
      data-admin-new-key
    >
      <h2 className={styles.dialogTitle}>{t('web_admin_server_new_key_title')}</h2>
      <label className={styles.field}>
        <span className={styles.label}>{t('web_admin_server_new_key_app')}</span>
        <TextInput value={app} onChange={setApp} label={t('web_admin_server_new_key_app')} width={480} autoFocus maxLength={64} />
        <span className={styles.help}>{t('web_admin_server_new_key_help')}</span>
      </label>
      <div className={styles.buttons}>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_server_cancel')}
        </AdminButton>
        <AdminButton kind="primary" type="submit" disabled={!app.trim() || busy}>
          {t('web_admin_server_create')}
        </AdminButton>
      </div>
    </form>
  )
}
