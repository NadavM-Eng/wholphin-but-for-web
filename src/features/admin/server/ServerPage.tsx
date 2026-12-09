// The admin Server page (design D, board P-Server): General, Branding and About beside Paths and storage and API keys, the restart and shut-down strips, and one draft for the configuration and branding with the Save/Discard bar.
import type { BrandingOptionsDto, ServerConfiguration } from '@jellyfin/sdk/lib/generated-client/models'
import { useIsMutating, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { notice } from '../ui/notices'
import { useApi } from '../../../api/session'
import { adminBytes } from '../ui/bytes'
import { AdminSwitch } from '../ui/AdminSwitch'
import { RestartDialog, ShutdownDialog } from '../shell/PowerDialogs'
import { AdminConfirm } from '../ui/AdminConfirm'
import { toNowPlayingRows } from '../api/nowPlaying'
import { useSessions, useStorage, useSystemInfo } from '../api/queries'
import { saveServer, serverKeys, useBranding, useCreateApiKey, useFolderFetchers, useLanguages, useRevokeApiKey, useServerConfig, useApiKeys, useSplash } from '../api/server'
import { POWER_MUTATION_KEY, useRestartServer, useShutdownServer } from '../api/serverActions'
import { describeAdminError } from '../api/useAdminMutation'
import { useDraft } from '../api/useDraft'
import { BlockEmpty, BlockError, BlockLoading } from '../overview/BlockStates'
import { isForbiddenError } from '../shell/gate'
import { AdminButton } from '../ui/AdminButton'
import { AdminForbidden } from '../ui/AdminForbidden'
import { DangerStrip } from '../ui/DangerStrip'
import { FolderBrowser } from '../ui/FolderBrowser'
import { FormRow, RowAction, RowValue, SwitchRow } from '../ui/FormRow'
import { LineIcon } from '../ui/LineIcon'
import { PictureDrop } from '../ui/PictureDrop'
import { NumberField } from '../ui/NumberField'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelColumns } from '../ui/Panel'
import { RequestServiceSummary } from '../seerrAccess/RequestServiceSummary'
import { ProgressBar2 } from '../ui/ProgressBar2'
import { SaveBar } from '../ui/SaveBar'
import { Select } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import styles from './Server.module.css'
import { countCssRules, maskKey, serverDisks } from './serverModel'
import { AdminDialog } from '../ui/AdminDialog'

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
  const [saving, setSaving] = useState(false)
  // why the last save failed (the Save bar's "failed" state, K-Tables); cleared by the next try
  const [saveError, setSaveError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<null | 'css' | 'cache' | 'metadata' | 'newKey' | 'restart' | 'shutdown' | 'removeSplash' | 'splash'>(null)
  const [revoking, setRevoking] = useState<{ key: string; app: string } | null>(null)
  const [revealed, setRevealed] = useState<string | null>(null)
  // the key just copied: a small "Copied" bubble under its Copy for 2 s (board S-Server-Libraries)
  const [copied, setCopied] = useState<string | null>(null)
  // a key just created: shown once, with Copy (K-Dialogs "shown once")
  const [newKey, setNewKey] = useState<{ app: string; token: string } | null>(null)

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

  // the server's name may be Hebrew or Arabic: it keeps its own direction inside the line
  const sub = info.data ? (
    <>
      <bdi dir="auto">{info.data.ServerName}</bdi>
      {' · '}
      <bdi dir="ltr">
        Jellyfin {info.data.Version ?? ''}
        {[info.data.OperatingSystemDisplayName ?? info.data.OperatingSystem, info.data.SystemArchitecture].filter(Boolean).length > 0 &&
          ` · ${[info.data.OperatingSystemDisplayName ?? info.data.OperatingSystem, info.data.SystemArchitecture].filter(Boolean).join(' ')}`}
      </bdi>
    </>
  ) : undefined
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
    setSaveError(null)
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
      notice(t('web_admin_server_saved'))
    } catch (e) {
      setSaveError(describeAdminError(e))
    } finally {
      setSaving(false)
    }
  }

  const copy = async (key: string) => {
    try {
      await navigator.clipboard.writeText(key)
      setCopied(key)
      window.setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000)
    } catch {
      notice(t('web_admin_server_copy_failed'), { kind: 'error' })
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
                  <AdminSwitch label={t('web_admin_server_splash')} checked={b.SplashscreenEnabled === true} onChange={(x) => setB('SplashscreenEnabled', x)} />
                  <RowAction onClick={() => setDialog('splash')} disabled={splash.upload.isPending} name="replace-splash">
                    {t('web_admin_server_replace')}
                  </RowAction>
                  <RowAction onClick={() => setDialog('removeSplash')} disabled={splash.remove.isPending} danger name="remove-splash">
                    {t('web_admin_server_remove')}
                  </RowAction>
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
            <RequestServiceSummary />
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
                  <BlockEmpty text={t('web_admin_server_no_disks')} />
                ) : (
                  <ul className={styles.disks}>
                    {disks.map((d, i) => (
                      <li key={d.key} className={styles.disk} data-admin-disk data-admin-row>
                        <span className={styles.diskHead}>
                          <span>
                            <span className={styles.diskName}>{t('web_admin_server_disk', { p1: i + 1 })}</span>
                            <span className={styles.muted}> · {t('web_admin_server_disk_of', { p1: bytes(d.totalBytes - d.usedBytes), p2: bytes(d.totalBytes) })}</span>
                          </span>
                          <span className={d.percent >= 90 ? styles.full : undefined}>{Math.round(d.percent)}%</span>
                        </span>
                        <ProgressBar2 value={d.percent} tone={d.percent >= 90 ? 'error' : 'accent'} label={t('web_admin_server_disk_label', { p1: i + 1 })} />
                        <ul className={styles.diskItems} aria-label={t('web_admin_server_disk_holds')}>
                          {d.roles.map((r) => (
                            <li key={r} className={styles.diskItem}>
                              {t(`web_admin_server_role_${r}`)}
                            </li>
                          ))}
                          {d.libraries.map((name) => (
                            <li key={`lib-${name}`} className={`${styles.diskItem} ${styles.diskLibrary}`} dir="auto">
                              {name}
                            </li>
                          ))}
                        </ul>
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
                <BlockEmpty text={t('web_admin_server_no_keys')} />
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
                        <span className={styles.copyWrap}>
                          <RowAction onClick={() => void copy(token)} name="copy">
                            {t('web_admin_server_copy')}
                          </RowAction>
                          {copied === token && (
                            <span className={styles.copied} role="status" data-admin-key-copied>
                              {t('web_admin_server_copied_short')}
                            </span>
                          )}
                        </span>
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

      <SaveBar busy={saving} error={saveError}
        dirty={draft.dirty}
        changeCount={changedKeys.size}
        names={[...changedKeys].map((k) => t(`web_admin_server_change_${k}`, { defaultValue: k }))}
        saving={saving}
        onSave={() => void save()}
        onDiscard={draft.reset}
        blocker={draft.blocker}
      />

      <RestartDialog
        open={dialog === 'restart'}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null)
          restart.mutate()
        }}
      />
      <ShutdownDialog
        open={dialog === 'shutdown'}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null)
          shutdown.mutate()
        }}
      />
      <AdminConfirm
        open={dialog === 'removeSplash'}
        tone="danger"
        title={t('web_admin_server_remove_splash_title')}
        body={t('web_admin_server_remove_splash_body')}
        cancelLabel={t('web_admin_server_cancel')}
        confirmLabel={t('web_admin_server_remove')}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null)
          splash.remove.mutate(undefined, { onSuccess: () => notice(t('web_admin_server_splash_removed')) })
        }}
      />
      <AdminConfirm
        open={revoking != null}
        tone="danger"
        title={t('web_admin_server_revoke_title', { p1: revoking?.app ?? '' })}
        body={t('web_admin_server_revoke_body')}
        cancelLabel={t('web_admin_server_cancel')}
        confirmLabel={t('web_admin_server_revoke_confirm')}
        onCancel={() => setRevoking(null)}
        onConfirm={() => {
          const key = revoking?.key
          setRevoking(null)
          if (key) revokeKey.mutate(key, { onSuccess: () => notice(t('web_admin_server_revoked')) })
        }}
      />
      <SplashDialog
        open={dialog === 'splash'}
        busy={splash.upload.isPending}
        onClose={() => setDialog(null)}
        onUpload={(f) =>
          splash.upload.mutate(f, {
            onSuccess: () => {
              setDialog(null)
              notice(t('web_admin_server_splash_saved'))
            },
          })
        }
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
            onSuccess: (token) => {
              setDialog(null)
              if (token) setNewKey({ app, token })
              else notice(t('web_admin_server_created'))
            },
          })
        }
      />
      <AdminDialog
        open={newKey != null}
        onClose={() => setNewKey(null)}
        title={t('web_admin_server_key_for', { p1: newKey?.app ?? '' })}
        icon="info"
        marker="admin-new-key-shown"
        buttons={
          <AdminButton kind="primary" onClick={() => setNewKey(null)}>
            {t('web_admin_user_done')}
          </AdminButton>
        }
      >
        <p className={styles.dialogText}>{t('web_admin_server_key_once')}</p>
        <div className={styles.keyBox}>
          <code className={styles.keyFull} data-admin-new-key-text>
            {newKey?.token}
          </code>
          <AdminButton kind="text" onClick={() => newKey && void copy(newKey.token)} data-admin-new-key-copy>
            <LineIcon name="copy" />
            {t('web_admin_server_copy')}
          </AdminButton>
        </div>
        {newKey && copied === newKey.token && (
          <p className={styles.dialogText} role="status">
            {t('web_admin_server_copied')}
          </p>
        )}
      </AdminDialog>
      <AdminDialog open={dialog === 'cache' || dialog === 'metadata'} onClose={() => setDialog(null)} label={t('web_admin_server_choose_folder')} size="wide">
        {(dialog === 'cache' || dialog === 'metadata') && (
          <div className={styles.dialog}>
            <h2 className={styles.dialogTitle}>{t(dialog === 'cache' ? 'web_admin_server_cache_path' : 'web_admin_server_metadata_path')}</h2>
            <FolderBrowser
              fetchDirectory={folders.fetchDirectory}
              fetchDrives={folders.fetchDrives}
              initialPath={(dialog === 'cache' ? c.CachePath : c.MetadataPath) ?? ''}
              actionLabel={t('web_admin_server_choose_this_folder')}
              help={t('web_admin_server_path_help')}
              onCancel={() => setDialog(null)}
              onPick={(path) => {
                setC(dialog === 'cache' ? 'CachePath' : 'MetadataPath', path)
                setDialog(null)
              }}
            />
          </div>
        )}
      </AdminDialog>
    </DashPage>
  )
}

/** The splash screen picture (board S-Server-Libraries): drop or choose, see it, then Upload. */
function SplashDialog({ open, busy, onClose, onUpload }: { open: boolean; busy: boolean; onClose: () => void; onUpload: (file: File) => void }) {
  const { t } = useTranslation()
  return (
    <AdminDialog open={open} onClose={onClose} label={t('web_admin_server_splash')} busy={busy} size="form">
      {open && <SplashForm busy={busy} onClose={onClose} onUpload={onUpload} />}
    </AdminDialog>
  )
}

function SplashForm({ busy, onClose, onUpload }: { busy: boolean; onClose: () => void; onUpload: (file: File) => void }) {
  const { t } = useTranslation()
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])
  return (
    <div className={styles.dialog} data-admin-splash-dialog>
      <h2 className={styles.dialogTitle}>{t('web_admin_server_splash')}</h2>
      <PictureDrop
        preview={url}
        onFile={(f) => {
          setFile(f)
          setUrl(URL.createObjectURL(f))
        }}
        hint={t('web_admin_server_splash_hint')}
        marker="splash"
      />
      <div className={styles.buttons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose} disabled={busy}>
          {t('web_admin_server_cancel')}
        </AdminButton>
        <AdminButton kind="primary" disabled={!file} loading={busy} onClick={() => file && onUpload(file)} data-admin-splash-upload>
          {t('web_admin_server_upload')}
        </AdminButton>
      </div>
    </div>
  )
}

function CssDialog({ open, value, onClose, onDone }: { open: boolean; value: string; onClose: () => void; onDone: (css: string) => void }) {
  const { t } = useTranslation()
  return (
    <AdminDialog open={open} onClose={onClose} label={t('web_admin_server_css_title')} size="wide">
      {open && <CssForm value={value} onClose={onClose} onDone={onDone} />}
    </AdminDialog>
  )
}

function CssForm({ value, onClose, onDone }: { value: string; onClose: () => void; onDone: (css: string) => void }) {
  const { t } = useTranslation()
  const [text, setText] = useState(value)
  const gutter = useRef<HTMLDivElement>(null)
  const lines = text === '' ? 1 : text.split('\n').length
  return (
    <div className={styles.dialog} data-admin-css>
      <h2 className={styles.dialogTitle}>{t('web_admin_server_css_title')}</h2>
      <p className={styles.help}>{t('web_admin_server_css_help')}</p>
      {/* line numbers beside the text, scrolled with it (S-Server-Libraries) */}
      <div className={styles.code} dir="ltr">
        <div ref={gutter} className={styles.gutter} aria-hidden="true">
          {Array.from({ length: lines }, (_, i) => (
            <span key={i}>{i + 1}</span>
          ))}
        </div>
        <textarea
          className={styles.textarea}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onScroll={(e) => {
            if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop
          }}
          rows={12}
          spellCheck={false}
          wrap="off"
          aria-label={t('web_admin_server_css_title')}
          autoFocus
        />
      </div>
      <p className={styles.help}>{t('web_admin_server_css_lines', { count: lines })}</p>
      <div className={styles.buttons} data-admin-dialog-buttons>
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
    <AdminDialog open={open} onClose={onClose} label={t('web_admin_server_new_key_title')} size="normal">
      {open && <NewKeyForm busy={busy} onClose={onClose} onCreate={onCreate} />}
    </AdminDialog>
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
        <TextInput value={app} onChange={setApp} label={t('web_admin_server_new_key_app')} width="full" autoFocus maxLength={64} />
        <span className={styles.help}>{t('web_admin_server_new_key_help')}</span>
      </label>
      <div className={styles.buttons} data-admin-dialog-buttons>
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
