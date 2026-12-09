// One person's Jellyfin settings (board ST-Person: audio and subtitle language, subtitle mode, next episode), which every app of theirs follows; changes wait in the page's save bar with the app settings.
import type { UserConfiguration } from '@jellyfin/sdk/lib/generated-client/models'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { JellyfinFields } from '../../../api/settingsCatalog/types'
import { JELLYFIN_SUBTITLE_MODES } from '../../../api/settingsCatalog/types'
import { useLanguageOptions } from './useLanguageName'
import { AdminButton } from '../ui/AdminButton'
import { AdminSwitch } from '../ui/AdminSwitch'
import { Panel } from '../ui/Panel'
import { Select } from '../ui/Select'
import { PersonSettingRow } from './PersonSettingRow'
import { PersonSettingRows } from './PersonSettingRows'
import { SourceChip } from './SourceChip'
import { JELLYFIN_LABEL_KEYS, SUBTITLE_MODE_KEYS } from './useJellyfinText'

type Shown = 'AudioLanguagePreference' | 'SubtitleLanguagePreference' | 'SubtitleMode' | 'EnableNextEpisodeAutoPlay'

export type JellyfinSettingsPanelProps = {
  name: string
  config: UserConfiguration | undefined
  draft: JellyfinFields
  onChange: <K extends keyof JellyfinFields>(field: K, value: JellyfinFields[K]) => void
  onUndo: (field: keyof JellyfinFields) => void
}

export function JellyfinSettingsPanel({ name, config, draft, onChange, onUndo }: JellyfinSettingsPanelProps) {
  const { t } = useTranslation()
  const languageList = useLanguageOptions()
  const value = <K extends Shown>(k: K): JellyfinFields[K] => (k in draft ? draft[k] : (config?.[k] as JellyfinFields[K]))
  const languages = (none: string) => [{ value: '', label: none }, ...languageList]
  const row = (k: Shown, control: ReactNode) => {
    const changed = k in draft
    return (
      <PersonSettingRow
        key={k}
        id={k}
        name={t(JELLYFIN_LABEL_KEYS[k])}
        control={control}
        changed={changed}
        chip={changed ? <SourceChip kind="pending" label={t('web_admin_settings_chip_will_be_you')} tip={t('web_admin_settings_tip_pending', { p1: name })} /> : undefined}
        action={
          changed ? (
            <AdminButton kind="text" onClick={() => onUndo(k)}>
              {t('web_admin_settings_undo')}
            </AdminButton>
          ) : undefined
        }
      />
    )
  }
  return (
    <Panel name="person-jellyfin" span={12} title={t('web_admin_settings_jf_title_person', { p1: name })} sub={t('web_admin_settings_jf_note_person', { p1: name })}>
      <PersonSettingRows>
        {row(
          'AudioLanguagePreference',
          <Select width={240} label={t(JELLYFIN_LABEL_KEYS.AudioLanguagePreference)} value={value('AudioLanguagePreference') ?? ''} onChange={(v) => onChange('AudioLanguagePreference', v)} options={languages(t('web_admin_settings_jf_original_sound'))} />,
        )}
        {row(
          'SubtitleLanguagePreference',
          <Select width={240} label={t(JELLYFIN_LABEL_KEYS.SubtitleLanguagePreference)} value={value('SubtitleLanguagePreference') ?? ''} onChange={(v) => onChange('SubtitleLanguagePreference', v)} options={languages(t('web_admin_settings_jf_no_language'))} />,
        )}
        {row(
          'SubtitleMode',
          <Select
            width={240}
            label={t(JELLYFIN_LABEL_KEYS.SubtitleMode)}
            value={value('SubtitleMode') ?? 'Default'}
            onChange={(v) => onChange('SubtitleMode', v as JellyfinFields['SubtitleMode'])}
            options={JELLYFIN_SUBTITLE_MODES.map((m) => ({ value: m, label: t(SUBTITLE_MODE_KEYS[m]) }))}
          />,
        )}
        {row('EnableNextEpisodeAutoPlay', <AdminSwitch checked={value('EnableNextEpisodeAutoPlay') === true} label={t(JELLYFIN_LABEL_KEYS.EnableNextEpisodeAutoPlay)} onChange={(v) => onChange('EnableNextEpisodeAutoPlay', v)} />)}
      </PersonSettingRows>
    </Panel>
  )
}
