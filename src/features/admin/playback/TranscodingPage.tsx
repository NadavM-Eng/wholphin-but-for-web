// The admin Transcoding page under Playback (board P-Transcoding): hardware acceleration with the settings each kind supports, audio, subtitles and fonts beside tone mapping, encoding, throttling and segments, and paths; one draft of the encoding configuration with the Save/Discard bar, asking first when the acceleration changes.
import type { DeinterlaceMethod, DownMixStereoAlgorithms, EncoderPreset, EncodingOptions, HardwareAccelerationType, TonemappingAlgorithm, TonemappingMode, TonemappingRange } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { nav } from '../../../app/nav'
import { notice } from '../ui/notices'
import { useApi } from '../../../api/session'
import { AdminConfirm } from '../ui/AdminConfirm'
import { playbackKeys, savePlayback, useEncodingConfig } from '../api/playback'
import { useFolderFetchers } from '../api/server'
import { describeAdminError } from '../api/useAdminMutation'
import { useDraft } from '../api/useDraft'
import { BlockError, BlockLoading } from '../overview/BlockStates'
import { isForbiddenError } from '../shell/gate'
import { AdminForbidden } from '../ui/AdminForbidden'
import { CheckList } from '../ui/CheckList'
import { FolderBrowser } from '../ui/FolderBrowser'
import { FormRow, RowAction, RowValue, SwitchRow } from '../ui/FormRow'
import { NumberField } from '../ui/NumberField'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelColumns } from '../ui/Panel'
import { SaveBar } from '../ui/SaveBar'
import { Select } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import serverStyles from '../server/Server.module.css'
import styles from './Playback.module.css'
import { lowerFirst } from './PlaybackPage'
import { codecsFor, HW_NAMES, HW_TYPES, hwType, shown, THREAD_CHOICES } from './playbackModel'
import { AdminDialog } from '../ui/AdminDialog'

const ALGORITHMS: readonly TonemappingAlgorithm[] = ['none', 'clip', 'linear', 'gamma', 'reinhard', 'hable', 'mobius', 'bt2390']
const MODES: readonly TonemappingMode[] = ['auto', 'max', 'rgb', 'lum', 'itp']
const RANGES: readonly TonemappingRange[] = ['auto', 'tv', 'pc']
const PRESETS: readonly EncoderPreset[] = ['auto', 'veryslow', 'slower', 'slow', 'medium', 'fast', 'faster', 'veryfast', 'superfast', 'ultrafast']
const DOWNMIX: readonly DownMixStereoAlgorithms[] = ['None', 'Dave750', 'NightmodeDialogue', 'Rfc7845', 'Ac4']
const DEINTERLACE: readonly DeinterlaceMethod[] = ['yadif', 'bwdif']

export default function TranscodingPage() {
  const { t } = useTranslation()
  const api = useApi()
  const qc = useQueryClient()
  const encoding = useEncodingConfig()
  const draft = useDraft<EncodingOptions>(encoding.data)
  const folders = useFolderFetchers()
  const [saving, setSaving] = useState(false)
  // why the last save failed (the Save bar's "failed" state, K-Tables); cleared by the next try
  const [saveError, setSaveError] = useState<string | null>(null)
  const [confirmHw, setConfirmHw] = useState(false)
  const [browse, setBrowse] = useState<null | 'TranscodingTempPath' | 'FallbackFontPath'>(null)

  const bar = <PageBar title={t('web_admin_playback_transcoding')} parent={{ label: t('web_admin_playback_title'), to: nav.admin.playback() }} />
  if (encoding.isError && isForbiddenError(encoding.error)) {
    return (
      <DashPage name="transcoding">
        {bar}
        <AdminForbidden />
      </DashPage>
    )
  }
  if (!encoding.data || !draft.value) {
    return (
      <DashPage name="transcoding">
        {bar}
        {encoding.isError ? <BlockError onRetry={() => void encoding.refetch()} /> : <BlockLoading />}
      </DashPage>
    )
  }

  const e = draft.value
  const type = hwType(e)
  const show = shown(type)
  const changedKeys = new Set(draft.changes.map((ch) => String(ch.path[0])))
  const changed = (k: keyof EncodingOptions) => changedKeys.has(k)
  const setE = <K extends keyof EncodingOptions>(k: K, v: EncodingOptions[K]) => draft.set([k], v)
  const label = (k: string) => t(`web_admin_playback_enc_${k}`)
  const names = [...changedKeys].map((k) => lowerFirst(label(k)))
  const hwChanged = changed('HardwareAccelerationType')

  const save = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      await savePlayback(api, [], draft.changes)
      await qc.invalidateQueries({ queryKey: playbackKeys.encoding() })
      draft.reset()
      notice(t('web_admin_playback_saved'))
    } catch (err) {
      setSaveError(describeAdminError(err))
    } finally {
      setSaving(false)
    }
  }

  const sw = (k: keyof EncodingOptions, opts: { indent?: boolean; help?: boolean } = {}) => (
    <SwitchRow label={label(k)} help={opts.help ? t(`web_admin_playback_enc_${k}_help`) : undefined} checked={!!e[k]} onChange={(v) => setE(k, v as never)} changed={changed(k)} indent={opts.indent} field={k} />
  )
  const num = (k: keyof EncodingOptions, o: { min?: number; max?: number; integer?: boolean; unit?: string; help?: boolean } = {}) => (
    <FormRow label={label(k)} help={o.help ? t(`web_admin_playback_enc_${k}_help`) : undefined} changed={changed(k)} field={k}>
      <NumberField value={(e[k] as number | null | undefined) ?? null} onChange={(n) => setE(k, (n ?? o.min ?? 0) as never)} label={label(k)} min={o.min} max={o.max} integer={o.integer} unit={o.unit} />
    </FormRow>
  )
  const select = <V extends string>(k: keyof EncodingOptions, values: readonly V[], text: (v: V) => string, fallback: V) => (
    <FormRow label={label(k)} changed={changed(k)} field={k}>
      <Select value={String(e[k] ?? fallback)} onChange={(v) => setE(k, v as never)} options={values.map((v) => ({ value: v, label: text(v) }))} label={label(k)} width={200} name={k} />
    </FormRow>
  )
  const text = (k: 'VaapiDevice' | 'QsvDevice') => (
    <FormRow label={label(k)} changed={changed(k)} field={k} indent>
      <TextInput value={e[k] ?? ''} onChange={(x) => setE(k, x)} label={label(k)} width={220} mono name={k} />
    </FormRow>
  )
  const path = (k: 'TranscodingTempPath' | 'FallbackFontPath') => (
    <FormRow label={label(k)} help={t(`web_admin_playback_enc_${k}_help`)} changed={changed(k)} field={k}>
      <TextInput value={e[k] ?? ''} onChange={(x) => setE(k, x || null)} label={label(k)} width={220} mono placeholder={k === 'TranscodingTempPath' ? t('web_admin_server_path_default') : undefined} name={k} />
      <RowAction onClick={() => setBrowse(k)} name={`browse-${k}`}>
        {t('web_admin_server_browse')}
      </RowAction>
    </FormRow>
  )
  const codecs = codecsFor(type)

  return (
    <DashPage name="transcoding">
      {bar}
      <PanelColumns
        start={
          <>
            <Panel name="hardware" title={t('web_admin_playback_hw')}>
              <div>
                <FormRow label={label('HardwareAccelerationType')} help={t('web_admin_playback_enc_HardwareAccelerationType_help')} changed={hwChanged} field="HardwareAccelerationType">
                  <Select
                    value={type}
                    onChange={(v) => setE('HardwareAccelerationType', v as HardwareAccelerationType)}
                    options={HW_TYPES.map((h) => ({ value: h, label: HW_NAMES[h] ?? t('web_admin_playback_hw_none') }))}
                    label={label('HardwareAccelerationType')}
                    width={240}
                    name="hardware"
                  />
                </FormRow>
                {show.vaapiDevice && text('VaapiDevice')}
                {show.qsvDevice && text('QsvDevice')}
                {show.decoding && codecs.length > 0 && (
                  <div className={styles.block} data-admin-row data-admin-field="HardwareDecodingCodecs">
                    <span className={styles.blockLabel}>
                      {label('HardwareDecodingCodecs')}
                      {changed('HardwareDecodingCodecs') && <span className={styles.dot} role="img" aria-label={t('web_admin_kit_unsaved_label')} />}
                    </span>
                    <CheckList
                      items={codecs.map((c) => ({ value: c.id, label: c.name }))}
                      value={e.HardwareDecodingCodecs ?? []}
                      onChange={(v) => setE('HardwareDecodingCodecs', v)}
                      label={label('HardwareDecodingCodecs')}
                      className={styles.codecs}
                    />
                  </div>
                )}
                {show.depth10 && sw('EnableDecodingColorDepth10Hevc')}
                {show.depth10 && sw('EnableDecodingColorDepth10Vp9')}
                {show.rext && sw('EnableDecodingColorDepth10HevcRext')}
                {show.rext && sw('EnableDecodingColorDepth12HevcRext')}
                {show.nvdec && sw('EnableEnhancedNvdecDecoder', { help: true })}
                {show.systemNative && sw('PreferSystemNativeHwDecoder')}
                {show.hwEncoding && sw('EnableHardwareEncoding')}
                {show.lowPower && sw('EnableIntelLowPowerH264HwEncoder', { indent: true })}
                {show.lowPower && sw('EnableIntelLowPowerHevcHwEncoder', { indent: true })}
                {sw('AllowHevcEncoding')}
                {sw('AllowAv1Encoding')}
              </div>
            </Panel>
            <Panel name="audio" title={t('web_admin_playback_audio')}>
              <div>
                {sw('EnableAudioVbr', { help: true })}
                {num('DownMixAudioBoost', { min: 0.5, max: 3, help: true })}
                {select('DownMixStereoAlgorithm', DOWNMIX, (v) => t(`web_admin_playback_downmix_${v}`), 'None')}
              </div>
            </Panel>
            <Panel name="subtitles" title={t('web_admin_playback_subtitles')}>
              <div>
                {sw('EnableSubtitleExtraction', { help: true })}
                {sw('EnableFallbackFont', { help: true })}
                {path('FallbackFontPath')}
              </div>
            </Panel>
          </>
        }
        end={
          <>
            {(show.tonemapSwitch || show.tonemapValues || show.vpp || show.videoToolboxTonemap) && (
              <Panel name="tonemapping" title={t('web_admin_playback_tonemapping')}>
                <div>
                  {show.tonemapSwitch && sw('EnableTonemapping', { help: true })}
                  {show.tonemapValues && select('TonemappingAlgorithm', ALGORITHMS, (v) => t(`web_admin_playback_algo_${v}`), 'bt2390')}
                  {show.tonemapMode && select('TonemappingMode', MODES, (v) => t(`web_admin_playback_mode_${v}`), 'auto')}
                  {show.tonemapValues && select('TonemappingRange', RANGES, (v) => t(`web_admin_playback_range_${v}`), 'auto')}
                  {show.tonemapValues && num('TonemappingDesat', { min: 0 })}
                  {show.tonemapValues && num('TonemappingPeak', { min: 0 })}
                  {show.tonemapValues && num('TonemappingParam', { min: 0 })}
                  {show.vpp && sw('EnableVppTonemapping', { help: true })}
                  {show.vpp && num('VppTonemappingBrightness', { min: 0, max: 100 })}
                  {show.vpp && num('VppTonemappingContrast', { min: 1, max: 2 })}
                  {show.videoToolboxTonemap && sw('EnableVideoToolboxTonemapping', { help: true })}
                </div>
              </Panel>
            )}
            <Panel name="encoding" title={t('web_admin_playback_encoding')}>
              <div>
                {select('EncoderPreset', PRESETS, (v) => t(`web_admin_playback_preset_${v}`), 'auto')}
                {num('H265Crf', { min: 0, max: 51, integer: true })}
                {num('H264Crf', { min: 0, max: 51, integer: true, help: true })}
                {select('DeinterlaceMethod', DEINTERLACE, (v) => v.toUpperCase(), 'yadif')}
                {sw('DeinterlaceDoubleRate', { help: true })}
                <FormRow label={label('EncodingThreadCount')} help={t('web_admin_playback_enc_EncodingThreadCount_help')} changed={changed('EncodingThreadCount')} field="EncodingThreadCount">
                  <Select
                    value={String(e.EncodingThreadCount ?? -1)}
                    onChange={(v) => setE('EncodingThreadCount', Number(v))}
                    options={THREAD_CHOICES.map((n) => ({ value: String(n), label: n === -1 ? t('web_admin_playback_auto') : n === 0 ? t('web_admin_playback_max') : String(n) }))}
                    label={label('EncodingThreadCount')}
                    width={200}
                    name="threads"
                  />
                </FormRow>
                {num('MaxMuxingQueueSize', { min: 1, integer: true, help: true })}
              </div>
            </Panel>
            <Panel name="throttling" title={t('web_admin_playback_throttling')}>
              <div>
                {sw('EnableThrottling', { help: true })}
                {num('ThrottleDelaySeconds', { min: 10, max: 3600, integer: true, unit: t('web_admin_playback_unit_s') })}
                {sw('EnableSegmentDeletion', { help: true })}
                {num('SegmentKeepSeconds', { min: 10, max: 3600, integer: true, unit: t('web_admin_playback_unit_s') })}
              </div>
            </Panel>
            <Panel name="paths" title={t('web_admin_playback_paths')}>
              <div>
                <FormRow label={label('EncoderAppPathDisplay')} help={t('web_admin_playback_enc_EncoderAppPathDisplay_help')} field="EncoderAppPathDisplay">
                  <RowValue>
                    <code className={styles.mono}>{e.EncoderAppPathDisplay || '–'}</code>
                  </RowValue>
                </FormRow>
                {path('TranscodingTempPath')}
              </div>
            </Panel>
          </>
        }
      />
      <SaveBar busy={saving} error={saveError}
        dirty={draft.dirty}
        changeCount={changedKeys.size}
        names={names}
        saving={saving}
        onSave={() => (hwChanged ? setConfirmHw(true) : void save())}
        onDiscard={draft.reset}
        blocker={draft.blocker}
      />
      <AdminConfirm
        open={confirmHw}
        title={t('web_admin_playback_hw_confirm_title')}
        icon="warn"
        body={t('web_admin_playback_hw_confirm_body', {
          p1: HW_NAMES[hwType(encoding.data ?? {})] ?? t('web_admin_playback_hw_none'),
          p2: HW_NAMES[hwType(e)] ?? t('web_admin_playback_hw_none'),
          p3: t('web_admin_playback_hw_none'),
        })}
        marker="admin-hw-confirm"
        cancelLabel={t('web_admin_users_cancel')}
        confirmLabel={t('web_admin_kit_save')}
        onCancel={() => setConfirmHw(false)}
        onConfirm={() => {
          setConfirmHw(false)
          void save()
        }}
      >
        {hwType(e) !== 'none' && (
          <dl className={styles.hwBox}>
            <dt>{t('web_admin_playback_hw_decoding')}</dt>
            <dd>{(e.HardwareDecodingCodecs ?? []).map((c) => c.toUpperCase()).join(', ') || t('web_admin_playback_hw_nothing')}</dd>
            <dt>{t('web_admin_playback_hw_encoding')}</dt>
            <dd>{['H.264', ...(e.AllowHevcEncoding ? ['HEVC'] : []), ...(e.AllowAv1Encoding ? ['AV1'] : [])].join(', ')}</dd>
          </dl>
        )}
      </AdminConfirm>
      <AdminDialog open={browse != null} onClose={() => setBrowse(null)} label={t('web_admin_server_choose_folder')} size="wide">
        {browse && (
          <div className={serverStyles.dialog}>
            <h2 className={serverStyles.dialogTitle}>{t('web_admin_server_choose_folder')}</h2>
            <FolderBrowser
              fetchDirectory={folders.fetchDirectory}
              fetchDrives={folders.fetchDrives}
              initialPath={e[browse] ?? ''}
              actionLabel={t('web_admin_server_choose_this_folder')}
              onCancel={() => setBrowse(null)}
              onPick={(p) => {
                setE(browse, p)
                setBrowse(null)
              }}
            />
          </div>
        )}
      </AdminDialog>
    </DashPage>
  )
}
