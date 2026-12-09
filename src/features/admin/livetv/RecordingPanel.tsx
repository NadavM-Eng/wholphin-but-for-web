// The Recording settings panel of the Live TV page (board L-LiveTv): guide days, where recordings go (folders with Browse), start early and stop late, the program run after a recording, and four switches; edits go into the page's draft.
import type { LiveTvOptions } from '@jellyfin/sdk/lib/generated-client/models'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFileFetchers } from '../api/livetv'
import { useFolderFetchers } from '../api/server'
import { AdminDialog } from '../ui/AdminDialog'
import { FolderBrowser } from '../ui/FolderBrowser'
import { FormRow, RowAction, SwitchRow } from '../ui/FormRow'
import { HelpMark } from '../ui/HelpMark'
import { NumberField } from '../ui/NumberField'
import { Panel } from '../ui/Panel'
import { Select } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import dialog from '../users/UserDialogs.module.css'
import { FilePicker } from './FilePicker'
import styles from './LiveTv.module.css'
import { GUIDE_DAYS, toMinutes, type RecordingField } from './liveTvModel'

type Browse = 'RecordingPath' | 'MovieRecordingPath' | 'SeriesRecordingPath' | 'RecordingPostProcessor' | null

export type RecordingPanelProps = {
  value: LiveTvOptions
  changed: (k: RecordingField) => boolean
  set: <K extends RecordingField>(k: K, v: LiveTvOptions[K]) => void
}

export function RecordingPanel({ value: v, changed, set }: RecordingPanelProps) {
  const { t } = useTranslation()
  const folders = useFolderFetchers()
  const files = useFileFetchers()
  const [browse, setBrowse] = useState<Browse>(null)
  const label = (key: string, help?: string) => (
    <>
      {t(key)}
      {help && <HelpMark text={t(help)} className={styles.help} />}
    </>
  )
  const path = (k: 'RecordingPath' | 'MovieRecordingPath' | 'SeriesRecordingPath' | 'RecordingPostProcessor', key: string, help?: string) => (
    <FormRow label={label(key, help)} changed={changed(k)} field={k}>
      <TextInput value={v[k] ?? ''} onChange={(x) => set(k, x === '' ? undefined : x)} label={t(key)} width={220} mono name={k} />
      <RowAction onClick={() => setBrowse(k)} name={`browse-${k}`}>
        {t('web_admin_livetv_browse')}
      </RowAction>
    </FormRow>
  )
  // "before" and "after" are in the label and the unit sits inside the field, as everywhere (audit F04)
  const minutes = (k: 'PrePaddingSeconds' | 'PostPaddingSeconds', key: string) => (
    <FormRow label={t(key)} changed={changed(k)} field={k}>
      <span className={styles.minutes}>
        <NumberField value={toMinutes(v[k])} onChange={(n) => set(k, Math.max(0, Math.round(n ?? 0)) * 60)} label={t(key)} min={0} max={240} integer unit={t('web_admin_livetv_min_unit')} />
      </span>
    </FormRow>
  )
  const toggle = (k: 'EnableRecordingSubfolders' | 'EnableOriginalAudioWithEncodedRecordings' | 'SaveRecordingNFO' | 'SaveRecordingImages', key: string) => (
    <SwitchRow label={t(key)} checked={v[k] === true} onChange={(x) => set(k, x)} changed={changed(k)} field={k} />
  )

  return (
    <Panel name="recording" title={t('web_admin_livetv_recording')}>
      <div>
        <h3 className={styles.subhead}>{t('web_admin_livetv_sub_guide')}</h3>
        <FormRow label={label('web_admin_livetv_guide_days_label', 'web_admin_livetv_guide_days_help')} changed={changed('GuideDays')} field="GuideDays">
          <Select
            value={v.GuideDays ? String(v.GuideDays) : ''}
            onChange={(x) => set('GuideDays', x === '' ? undefined : Number(x))}
            options={[{ value: '', label: t('web_admin_livetv_auto') }, ...GUIDE_DAYS.map((d) => ({ value: String(d), label: String(d) }))]}
            label={t('web_admin_livetv_guide_days_label')}
            width={120}
            name="guide-days"
          />
        </FormRow>
        <h3 className={styles.subhead}>{t('web_admin_livetv_sub_where')}</h3>
        {path('RecordingPath', 'web_admin_livetv_rec_folder')}
        {path('MovieRecordingPath', 'web_admin_livetv_movies', 'web_admin_livetv_movies_help')}
        {path('SeriesRecordingPath', 'web_admin_livetv_series', 'web_admin_livetv_series_help')}
        {minutes('PrePaddingSeconds', 'web_admin_livetv_start_early')}
        {minutes('PostPaddingSeconds', 'web_admin_livetv_stop_late')}
        <h3 className={styles.subhead}>{t('web_admin_livetv_sub_after')}</h3>
        {path('RecordingPostProcessor', 'web_admin_livetv_run_program')}
        <FormRow label={label('web_admin_livetv_with_args', 'web_admin_livetv_args_help')} changed={changed('RecordingPostProcessorArguments')} field="RecordingPostProcessorArguments">
          <TextInput value={v.RecordingPostProcessorArguments ?? ''} onChange={(x) => set('RecordingPostProcessorArguments', x)} label={t('web_admin_livetv_with_args')} width={220} mono name="post-args" />
        </FormRow>
        {toggle('EnableRecordingSubfolders', 'web_admin_livetv_subfolders')}
        {toggle('EnableOriginalAudioWithEncodedRecordings', 'web_admin_livetv_original_audio')}
        {toggle('SaveRecordingNFO', 'web_admin_livetv_save_nfo')}
        {toggle('SaveRecordingImages', 'web_admin_livetv_save_images')}
      </div>
      <AdminDialog open={browse != null} onClose={() => setBrowse(null)} label={t(browse === 'RecordingPostProcessor' ? 'web_admin_livetv_choose_file' : 'web_admin_livetv_choose_folder')} size="wide" marker="admin-livetv-browse">
        {browse && (
          <div className={dialog.dialog}>
            <h2 className={dialog.title}>{t(browse === 'RecordingPostProcessor' ? 'web_admin_livetv_choose_file' : 'web_admin_livetv_choose_folder')}</h2>
            {browse === 'RecordingPostProcessor' ? (
              <FilePicker
                fetchEntries={files.fetchEntries}
                fetchDrives={files.fetchDrives}
                initialPath={v.RecordingPostProcessor ?? ''}
                onCancel={() => setBrowse(null)}
                onPick={(p) => {
                  set('RecordingPostProcessor', p)
                  setBrowse(null)
                }}
              />
            ) : (
              <FolderBrowser
                fetchDirectory={folders.fetchDirectory}
                fetchDrives={folders.fetchDrives}
                initialPath={v[browse] ?? ''}
                actionLabel={t('web_admin_livetv_choose')}
                onCancel={() => setBrowse(null)}
                onPick={(p) => {
                  set(browse, p)
                  setBrowse(null)
                }}
              />
            )}
          </div>
        )}
      </AdminDialog>
    </Panel>
  )
}
