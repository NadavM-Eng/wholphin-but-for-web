// The Add / Edit tuner dialog (sheet S-LiveTv): the tuner type, HDHomeRuns found on the server's network or an address, a name and the type's options; the server reads the tuner before it keeps it and refuses one it cannot read.
import type { NameIdPair, TunerHostInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDiscoverTuners, useFileFetchers, useSaveTuner } from '../api/livetv'
import { AdminButton } from '../ui/AdminButton'
import { AdminDialog } from '../ui/AdminDialog'
import { CheckBox } from '../ui/CheckBox'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { NumberField } from '../ui/NumberField'
import radio from '../ui/RadioList.module.css'
import { Select } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import dialog from '../users/UserDialogs.module.css'
import { FilePicker } from './FilePicker'
import styles from './LiveTv.module.css'
import { newTuner, sameType, TUNER_HDHOMERUN, TUNER_M3U, tunerAddress } from './liveTvModel'
import { useTunerKind } from './useTunerKind'

/** The tuner being edited, or `'new'` to add one; null when closed. */
export type TunerDialogTarget = TunerHostInfo | 'new' | null

export function TunerDialog({ target, types, onClose }: { target: TunerDialogTarget; types: readonly NameIdPair[]; onClose: () => void }) {
  const { t } = useTranslation()
  const save = useSaveTuner()
  return (
    <AdminDialog open={target != null} onClose={onClose} label={t(target === 'new' ? 'web_admin_livetv_add_tuner_title' : 'web_admin_livetv_edit_tuner_title')} size="form" busy={save.isPending} marker="admin-livetv-tuner">
      {target != null && <TunerForm target={target} types={types} save={save} onClose={onClose} />}
    </AdminDialog>
  )
}

const OTHER = 'other'

function TunerForm({ target, types, save, onClose }: { target: TunerHostInfo | 'new'; types: readonly NameIdPair[]; save: ReturnType<typeof useSaveTuner>; onClose: () => void }) {
  const { t } = useTranslation()
  const kind = useTunerKind()
  const editing = target !== 'new'
  const typeIds = types.map((x) => x.Id ?? '').filter(Boolean)
  const firstType = typeIds.find((x) => sameType(x, TUNER_HDHOMERUN)) ?? typeIds[0] ?? TUNER_HDHOMERUN
  const [form, setForm] = useState<TunerHostInfo>(() => (editing ? { ...target } : newTuner(firstType)))
  // which found HDHomeRun is chosen (its DeviceId), or OTHER for an address typed in
  const [picked, setPicked] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const [browsing, setBrowsing] = useState(false)
  const files = useFileFetchers()
  const hdhr = sameType(form.Type, TUNER_HDHOMERUN)
  const m3u = sameType(form.Type, TUNER_M3U)
  const discover = useDiscoverTuners(hdhr && !editing)
  const found = discover.data ?? []
  const choice = picked ?? (found[0]?.DeviceId ?? found[0]?.Url ?? OTHER)
  const showAddress = !hdhr || editing || choice === OTHER || (discover.isFetched && found.length === 0)
  const set = <K extends keyof TunerHostInfo>(k: K, v: TunerHostInfo[K]) => setForm((f) => ({ ...f, [k]: v }))

  const chosenDevice = hdhr && !editing && !showAddress ? found.find((d) => (d.DeviceId ?? d.Url) === choice) : undefined
  const url = chosenDevice ? (chosenDevice.Url ?? '') : (form.Url ?? '').trim()
  const blocked = url === '' || (failedUrl != null && failedUrl === url)

  const submit = () => {
    if (blocked || save.isPending) return
    setError(null)
    const body: TunerHostInfo = {
      ...form,
      Url: url,
      ...(chosenDevice ? { DeviceId: chosenDevice.DeviceId, FriendlyName: form.FriendlyName || chosenDevice.FriendlyName } : null),
    }
    save.mutate(body, {
      onSuccess: () => {
        notice(t(editing ? 'web_admin_livetv_tuner_saved' : 'web_admin_livetv_tuner_added'))
        onClose()
      },
      onError: () => {
        setFailedUrl(url)
        setError(t('web_admin_livetv_tuner_failed'))
      },
    })
  }

  if (browsing) {
    return (
      <div className={dialog.dialog} data-admin-livetv-browse>
        <h2 className={dialog.title}>{t('web_admin_livetv_choose_file')}</h2>
        <FilePicker
          fetchEntries={files.fetchEntries}
          fetchDrives={files.fetchDrives}
          initialPath={form.Url ?? ''}
          onCancel={() => setBrowsing(false)}
          onPick={(p) => {
            set('Url', p)
            setBrowsing(false)
          }}
        />
      </div>
    )
  }

  const addressError = error && (
    <span className={dialog.error} role="alert" data-admin-field-error>
      <LineIcon name="error" size={18} />
      {error}
    </span>
  )

  return (
    <form
      className={dialog.dialog}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      data-admin-livetv-tuner-form
    >
      <h2 className={dialog.title}>{t(editing ? 'web_admin_livetv_edit_tuner_title' : 'web_admin_livetv_add_tuner_title')}</h2>
      <div className={dialog.field}>
        <span className={dialog.label}>{t('web_admin_livetv_tuner_type')}</span>
        <Select
          value={form.Type ?? ''}
          onChange={(v) => {
            setForm((f) => ({ ...newTuner(v), FriendlyName: f.FriendlyName }))
            setError(null)
          }}
          options={typeIds.map((id) => ({ value: id, label: kind(id, types) }))}
          label={t('web_admin_livetv_tuner_type')}
          width={512}
          disabled={editing}
          name="tuner-type"
        />
      </div>

      {hdhr && !editing && (
        <div className={styles.found} data-admin-livetv-found>
          <span className={styles.foundHead}>
            <span className={styles.foundTitle}>{t('web_admin_livetv_found')}</span>
            <AdminButton kind="text" onClick={() => void discover.refetch()} loading={discover.isFetching} data-admin-livetv-search-again>
              <LineIcon name="refresh" />
              {t('web_admin_livetv_search_again')}
            </AdminButton>
          </span>
          {discover.isFetching && found.length === 0 ? (
            <span className={styles.quiet}>{t('web_admin_livetv_searching')}</span>
          ) : discover.isError ? (
            <span className={styles.quiet}>{t('web_admin_livetv_search_failed')}</span>
          ) : found.length === 0 ? (
            <span className={styles.quiet}>{t('web_admin_livetv_none_found')}</span>
          ) : (
            <div role="radiogroup" aria-label={t('web_admin_livetv_found')} className={radio.list}>
              {[...found.map((d) => ({ key: d.DeviceId ?? d.Url ?? '', title: d.FriendlyName || kind(d.Type, types), detail: `${tunerAddress(d)} · ${t('web_admin_livetv_device_tuners', { count: d.TunerCount ?? 0 })}` })), { key: OTHER, title: t('web_admin_livetv_other_address'), detail: '' }].map((d) => (
                <label key={d.key} className={`${radio.item} ${styles.device}`} data-chosen={choice === d.key || undefined}>
                  <input type="radio" name="hdhomerun" checked={choice === d.key} onChange={() => setPicked(d.key)} className={radio.input} data-focusable data-admin-livetv-device={d.key} />
                  <span className={radio.ring} aria-hidden="true" />
                  <span className={radio.text}>
                    <span className={styles.deviceName}>{d.title}</span>
                    {d.detail && <span className={styles.quietLine}>{d.detail}</span>}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {!m3u && showAddress && (
        <label className={dialog.field}>
          <span className={dialog.label}>{t('web_admin_livetv_address')}</span>
          <TextInput value={form.Url ?? ''} onChange={(v) => set('Url', v)} label={t('web_admin_livetv_address')} width="full" mono invalid={!!error} placeholder={hdhr ? '192.0.2.31' : undefined} name="tuner-address" />
          {addressError}
        </label>
      )}

      <label className={dialog.field}>
        <span className={dialog.label}>{t('web_admin_livetv_name')}</span>
        <TextInput value={form.FriendlyName ?? ''} onChange={(v) => set('FriendlyName', v)} label={t('web_admin_livetv_name')} width="full" maxLength={100} placeholder={chosenDevice?.FriendlyName ?? undefined} name="tuner-name" />
      </label>

      {m3u && (
        <>
          <div className={dialog.field}>
            <span className={dialog.label}>{t('web_admin_livetv_file_or_address')}</span>
            <span className={styles.withButton}>
              <TextInput value={form.Url ?? ''} onChange={(v) => set('Url', v)} label={t('web_admin_livetv_file_or_address')} width="full" mono invalid={!!error} className={styles.grow} name="tuner-url" />
              <AdminButton kind="outline" onClick={() => setBrowsing(true)} data-admin-livetv-browse-file>
                {t('web_admin_livetv_browse')}
              </AdminButton>
            </span>
            {addressError}
          </div>
          <div className={styles.pair}>
            <label className={dialog.field}>
              <span className={dialog.label}>{t('web_admin_livetv_streams')}</span>
              <NumberField value={form.TunerCount ?? 0} onChange={(n) => set('TunerCount', n ?? 0)} label={t('web_admin_livetv_streams')} min={0} integer width={160} />
              <span className={dialog.help}>{t('web_admin_livetv_streams_help')}</span>
            </label>
            <label className={dialog.field}>
              <span className={dialog.label}>{t('web_admin_livetv_fallback_bitrate')}</span>
              <NumberField
                value={form.FallbackMaxStreamingBitrate ? form.FallbackMaxStreamingBitrate / 1_000_000 : null}
                onChange={(n) => set('FallbackMaxStreamingBitrate', n ? Math.round(n * 1_000_000) : 30_000_000)}
                label={t('web_admin_livetv_fallback_bitrate')}
                min={1}
                unit="Mbit/s"
                width={160}
              />
            </label>
          </div>
          <div className={styles.checkGrid}>
            <CheckBox checked={!!form.AllowFmp4TranscodingContainer} onChange={(v) => set('AllowFmp4TranscodingContainer', v)} marker="fmp4">
              {t('web_admin_livetv_fmp4')}
            </CheckBox>
            <CheckBox checked={!!form.AllowStreamSharing} onChange={(v) => set('AllowStreamSharing', v)} marker="share">
              {t('web_admin_livetv_share')}
            </CheckBox>
            <CheckBox checked={!!form.EnableStreamLooping} onChange={(v) => set('EnableStreamLooping', v)} marker="loop">
              {t('web_admin_livetv_loop')}
            </CheckBox>
            <CheckBox checked={!!form.IgnoreDts} onChange={(v) => set('IgnoreDts', v)} marker="dts">
              {t('web_admin_livetv_ignore_dts')}
            </CheckBox>
            <CheckBox checked={!!form.ReadAtNativeFramerate} onChange={(v) => set('ReadAtNativeFramerate', v)} marker="native">
              {t('web_admin_livetv_native_rate')}
            </CheckBox>
          </div>
        </>
      )}

      {hdhr && (
        <>
          <div className={styles.checkColumn}>
            <CheckBox checked={!!form.ImportFavoritesOnly} onChange={(v) => set('ImportFavoritesOnly', v)} marker="favourites">
              {t('web_admin_livetv_only_favourites')}
            </CheckBox>
            <CheckBox checked={!!form.AllowHWTranscoding} onChange={(v) => set('AllowHWTranscoding', v)} marker="hw">
              {t('web_admin_livetv_allow_hw')}
            </CheckBox>
          </div>
          <p className={dialog.help}>{t('web_admin_livetv_drm')}</p>
        </>
      )}

      <div className={dialog.buttons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose} disabled={save.isPending}>
          {t('web_admin_livetv_cancel')}
        </AdminButton>
        <AdminButton kind="primary" type="submit" disabled={blocked} loading={save.isPending} data-admin-livetv-tuner-save>
          {t(editing ? 'web_admin_livetv_save' : 'web_admin_livetv_add_tuner')}
        </AdminButton>
      </div>
    </form>
  )
}
