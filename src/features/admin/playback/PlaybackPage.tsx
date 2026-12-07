// The admin Playback page (board P-Playback): a summary of the transcoding settings leading to their page, resume and streaming beside trickplay, one draft of the server configuration with the Save/Discard bar.
import type { ProcessPriorityClass, ServerConfiguration, TrickplayOptions, TrickplayScanBehavior } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { nav } from '../../../app/nav'
import { notice } from '../ui/notices'
import { useApi } from '../../../api/session'
import { savePlayback, useEncodingConfig } from '../api/playback'
import { serverKeys, useServerConfig } from '../api/server'
import { describeAdminError } from '../api/useAdminMutation'
import { useDraft } from '../api/useDraft'
import { BlockError, BlockLoading } from '../overview/BlockStates'
import { isForbiddenError } from '../shell/gate'
import { AdminForbidden } from '../ui/AdminForbidden'
import { FormRow, SwitchRow } from '../ui/FormRow'
import { NumberField } from '../ui/NumberField'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelColumns, PanelNote } from '../ui/Panel'
import { SaveBar } from '../ui/SaveBar'
import { Select } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import styles from './Playback.module.css'
import { formatWidths, parseWidths, summaryParts } from './playbackModel'

const PRIORITIES: readonly ProcessPriorityClass[] = ['High', 'AboveNormal', 'Normal', 'BelowNormal', 'Idle']
const SCANS: readonly TrickplayScanBehavior[] = ['NonBlocking', 'Blocking']

/** The label key of each saved field, for the Save bar's list of changes. */
const LABELS: Record<string, string> = {
  MinResumePct: 'web_admin_playback_min_resume_pct',
  MaxResumePct: 'web_admin_playback_max_resume_pct',
  MinResumeDurationSeconds: 'web_admin_playback_min_resume_duration',
  MinAudiobookResume: 'web_admin_playback_min_audiobook',
  MaxAudiobookResume: 'web_admin_playback_max_audiobook',
  RemoteClientBitrateLimit: 'web_admin_playback_bitrate',
  EnableHwAcceleration: 'web_admin_playback_tp_hw_decoding',
  EnableHwEncoding: 'web_admin_playback_tp_hw_encoding',
  EnableKeyFrameOnlyExtraction: 'web_admin_playback_tp_key_frames',
  ScanBehavior: 'web_admin_playback_tp_scan',
  ProcessPriority: 'web_admin_playback_tp_priority',
  Interval: 'web_admin_playback_tp_interval',
  WidthResolutions: 'web_admin_playback_tp_widths',
  TileWidth: 'web_admin_playback_tp_tile',
  TileHeight: 'web_admin_playback_tp_tile',
  JpegQuality: 'web_admin_playback_tp_jpeg',
  Qscale: 'web_admin_playback_tp_qscale',
  ProcessThreads: 'web_admin_playback_tp_threads',
}

/** "Internet streaming limit" → "internet streaming limit" for the Save bar (a leading acronym stays). */
export const lowerFirst = (s: string) => (s.length > 1 && s[1] === s[1]?.toLocaleLowerCase() ? s.charAt(0).toLocaleLowerCase() + s.slice(1) : s)

export default function PlaybackPage() {
  const { t } = useTranslation()
  const api = useApi()
  const qc = useQueryClient()
  const config = useServerConfig()
  const encoding = useEncodingConfig()
  const draft = useDraft<ServerConfiguration>(config.data)
  const [saving, setSaving] = useState(false)
  // why the last save failed (the Save bar's "failed" state, K-Tables); cleared by the next try
  const [saveError, setSaveError] = useState<string | null>(null)
  const [widthsText, setWidthsText] = useState<string | null>(null)

  const bar = <PageBar title={t('web_admin_playback_title')} />
  if (config.isError && isForbiddenError(config.error)) {
    return (
      <DashPage name="playback">
        {bar}
        <AdminForbidden />
      </DashPage>
    )
  }
  if (!config.data || !draft.value) {
    return (
      <DashPage name="playback">
        {bar}
        {config.isError ? <BlockError onRetry={() => void config.refetch()} /> : <BlockLoading />}
      </DashPage>
    )
  }

  const c = draft.value
  const tp: TrickplayOptions = c.TrickplayOptions ?? {}
  const changedKeys = new Set(draft.changes.map((ch) => String(ch.path[ch.path[0] === 'TrickplayOptions' ? 1 : 0])))
  const changed = (k: string) => changedKeys.has(k)
  const setC = <K extends keyof ServerConfiguration>(k: K, v: ServerConfiguration[K]) => draft.set([k], v)
  const setT = <K extends keyof TrickplayOptions>(k: K, v: TrickplayOptions[K]) => draft.set(['TrickplayOptions', k], v)
  const names = [...changedKeys].map((k) => lowerFirst(LABELS[k] ? t(LABELS[k]) : k))
  const resumeBad = (c.MinResumePct ?? 0) >= (c.MaxResumePct ?? 100)
  const widthsShown = widthsText ?? formatWidths(tp.WidthResolutions)
  // every part must be a whole number of pixels (board S-Devices-Playback: "320, 480, abc" is refused)
  const widthsBad = parseWidths(widthsShown).length === 0 || widthsShown.split(/[\s,]+/).some((part) => part !== '' && !/^\d+$/.test(part))

  const save = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      await savePlayback(api, draft.changes, [])
      await qc.invalidateQueries({ queryKey: serverKeys.config() })
      draft.reset()
      setWidthsText(null)
      notice(t('web_admin_playback_saved'))
    } catch (e) {
      setSaveError(describeAdminError(e))
    } finally {
      setSaving(false)
    }
  }

  const num = (k: keyof ServerConfiguration, labelKey: string, unit: string, min: number, max?: number) => (
    <FormRow
      label={t(labelKey)}
      help={k === 'MinResumePct' && resumeBad ? undefined : t(`${labelKey}_help`)}
      error={k === 'MinResumePct' && resumeBad ? t('web_admin_playback_resume_bad', { p1: c.MaxResumePct ?? 100 }) : null}
      changed={changed(k)}
      field={k}
    >
      <NumberField value={(c[k] as number | undefined) ?? null} onChange={(n) => setC(k, (n ?? 0) as never)} label={t(labelKey)} min={min} max={max} integer unit={unit} invalid={(k === 'MinResumePct' || k === 'MaxResumePct') && resumeBad} />
    </FormRow>
  )
  const tpNum = (k: keyof TrickplayOptions, labelKey: string, unit: string | undefined, min: number, max?: number) => (
    <FormRow label={t(labelKey)} changed={changed(k)} field={k}>
      <NumberField value={(tp[k] as number | undefined) ?? null} onChange={(n) => setT(k, (n ?? min) as never)} label={t(labelKey)} min={min} max={max} integer unit={unit} />
    </FormRow>
  )
  const mbit = c.RemoteClientBitrateLimit ? Math.round((c.RemoteClientBitrateLimit / 1_000_000) * 100) / 100 : null

  return (
    <DashPage name="playback">
      {bar}
      <PanelColumns
        start={
          <>
            <Panel
              name="transcoding"
              title={t('web_admin_playback_transcoding')}
              end={
                <Link to={nav.admin.transcoding()} className={styles.headLink} data-focusable>
                  {t('web_admin_playback_transcoding_settings')}
                </Link>
              }
            >
              {encoding.isError ? (
                <BlockError onRetry={() => void encoding.refetch()} />
              ) : !encoding.data ? (
                <BlockLoading />
              ) : (
                <Link to={nav.admin.transcoding()} className={styles.summary} data-focusable data-admin-transcoding-summary>
                  <span>
                    {summaryParts(encoding.data).map((p, i) => (
                      <span key={p.key} className={i === 0 ? styles.strong : styles.muted}>
                        {i > 0 && ' · '}
                        {t(p.key, { p1: p.p1 })}
                      </span>
                    ))}
                  </span>
                  <span className={styles.chevron} aria-hidden="true">
                    ›
                  </span>
                </Link>
              )}
            </Panel>
            <Panel name="resume" title={t('web_admin_playback_resume')}>
              <div>
                {num('MinResumePct', 'web_admin_playback_min_resume_pct', '%', 0, 100)}
                {num('MaxResumePct', 'web_admin_playback_max_resume_pct', '%', 1, 100)}
                {num('MinResumeDurationSeconds', 'web_admin_playback_min_resume_duration', t('web_admin_playback_unit_s'), 0)}
                {num('MinAudiobookResume', 'web_admin_playback_min_audiobook', t('web_admin_playback_unit_min'), 0, 100)}
                {num('MaxAudiobookResume', 'web_admin_playback_max_audiobook', t('web_admin_playback_unit_min'), 1, 100)}
              </div>
            </Panel>
            <Panel name="streaming" title={t('web_admin_playback_streaming')}>
              <div>
                <FormRow label={t('web_admin_playback_bitrate')} help={t('web_admin_playback_bitrate_help')} changed={changed('RemoteClientBitrateLimit')} field="RemoteClientBitrateLimit">
                  <NumberField value={mbit} onChange={(n) => setC('RemoteClientBitrateLimit', n ? Math.trunc(n * 1_000_000) : 0)} label={t('web_admin_playback_bitrate')} min={0} unit="Mbit/s" placeholder={t('web_admin_playback_no_limit')} />
                </FormRow>
              </div>
              <PanelNote>{t('web_admin_playback_bitrate_per_user')}</PanelNote>
            </Panel>
          </>
        }
        end={
          <Panel name="trickplay" title={t('web_admin_playback_trickplay')} sub={t('web_admin_playback_trickplay_sub')}>
            <div>
              <h3 className={styles.subhead}>{t('web_admin_playback_tp_generation')}</h3>
              <SwitchRow label={t('web_admin_playback_tp_hw_decoding')} checked={!!tp.EnableHwAcceleration} onChange={(v) => setT('EnableHwAcceleration', v)} changed={changed('EnableHwAcceleration')} field="EnableHwAcceleration" />
              <SwitchRow label={t('web_admin_playback_tp_hw_encoding')} help={t('web_admin_playback_tp_hw_encoding_help')} checked={!!tp.EnableHwEncoding} onChange={(v) => setT('EnableHwEncoding', v)} changed={changed('EnableHwEncoding')} field="EnableHwEncoding" />
              <SwitchRow label={t('web_admin_playback_tp_key_frames')} help={t('web_admin_playback_tp_key_frames_help')} checked={!!tp.EnableKeyFrameOnlyExtraction} onChange={(v) => setT('EnableKeyFrameOnlyExtraction', v)} changed={changed('EnableKeyFrameOnlyExtraction')} field="EnableKeyFrameOnlyExtraction" />
              <FormRow label={t('web_admin_playback_tp_scan')} changed={changed('ScanBehavior')} field="ScanBehavior">
                <Select value={tp.ScanBehavior ?? 'NonBlocking'} onChange={(v) => setT('ScanBehavior', v as TrickplayScanBehavior)} options={SCANS.map((s) => ({ value: s, label: t(`web_admin_playback_scan_${s}`) }))} label={t('web_admin_playback_tp_scan')} width={200} name="scan" />
              </FormRow>
              <FormRow label={t('web_admin_playback_tp_priority')} changed={changed('ProcessPriority')} field="ProcessPriority">
                <Select value={tp.ProcessPriority ?? 'BelowNormal'} onChange={(v) => setT('ProcessPriority', v as ProcessPriorityClass)} options={PRIORITIES.map((p) => ({ value: p, label: t(`web_admin_playback_priority_${p}`) }))} label={t('web_admin_playback_tp_priority')} width={200} name="priority" />
              </FormRow>
              <h3 className={styles.subhead}>{t('web_admin_playback_tp_pictures')}</h3>
              {tpNum('Interval', 'web_admin_playback_tp_interval', 'ms', 1)}
              <FormRow label={t('web_admin_playback_tp_widths')} help={widthsBad ? undefined : t('web_admin_playback_tp_widths_help')} error={widthsBad ? t('web_admin_playback_tp_widths_bad') : null} changed={changed('WidthResolutions')} field="WidthResolutions">
                <TextInput
                  value={widthsText ?? formatWidths(tp.WidthResolutions)}
                  onChange={(x) => {
                    setWidthsText(x)
                    setT('WidthResolutions', parseWidths(x))
                  }}
                  label={t('web_admin_playback_tp_widths')}
                  width={160}
                  invalid={widthsBad}
                  name="widths"
                />
                <span className={styles.unit}>px</span>
              </FormRow>
              <FormRow label={t('web_admin_playback_tp_tile')} changed={changed('TileWidth') || changed('TileHeight')} field="Tile">
                <NumberField value={tp.TileWidth ?? null} onChange={(n) => setT('TileWidth', n ?? 1)} label={t('web_admin_playback_tp_tile_width')} min={1} integer />
                <span className={styles.unit} aria-hidden="true">
                  ×
                </span>
                <NumberField value={tp.TileHeight ?? null} onChange={(n) => setT('TileHeight', n ?? 1)} label={t('web_admin_playback_tp_tile_height')} min={1} integer />
              </FormRow>
              {tpNum('JpegQuality', 'web_admin_playback_tp_jpeg', undefined, 1, 100)}
              {tpNum('Qscale', 'web_admin_playback_tp_qscale', undefined, 2, 31)}
              {tpNum('ProcessThreads', 'web_admin_playback_tp_threads', undefined, 0)}
            </div>
          </Panel>
        }
      />
      <SaveBar busy={saving} error={saveError} dirty={draft.dirty} changeCount={changedKeys.size} names={names} saving={saving} invalidCount={(resumeBad ? 1 : 0) + (widthsBad ? 1 : 0)} onSave={() => void save()} onDiscard={() => (draft.reset(), setWidthsText(null))} blocker={draft.blocker} />
    </DashPage>
  )
}
