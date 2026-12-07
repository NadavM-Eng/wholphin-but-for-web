// "Defaults for all libraries" (design D, board P-LibraryDefaults): display and grouping, chapter images, metadata language and NFO files, from the server configuration and its `metadata` and `xbmcmetadata` sections, on one draft with the Save/Discard bar.
import type { ImageResolution, MetadataConfiguration, ServerConfiguration, XbmcMetadataOptions } from '@jellyfin/sdk/lib/generated-client/models'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { nav } from '../../../app/nav'
import { notice } from '../ui/notices'
import { useApi } from '../../../api/session'
import { updateConfig } from '../api/configQueue'
import { adminKey } from '../api/keys'
import { useCountries, useCultures } from '../api/libraries'
import { namedConfigResource, serverConfigResource } from '../api/resources'
import { serverKeys, useServerConfig } from '../api/server'
import { describeAdminError } from '../api/useAdminMutation'
import { useDraft } from '../api/useDraft'
import { useUsersList } from '../api/users'
import { BlockError, BlockLoading } from '../overview/BlockStates'
import { isForbiddenError } from '../shell/gate'
import { AdminForbidden } from '../ui/AdminForbidden'
import { FormRow, SwitchRow } from '../ui/FormRow'
import { NumberField } from '../ui/NumberField'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelColumns, PanelNote } from '../ui/Panel'
import { SaveBar } from '../ui/SaveBar'
import { Select } from '../ui/Select'

interface DefaultsDraft {
  system: ServerConfiguration
  metadata: MetadataConfiguration
  nfo: XbmcMetadataOptions
}

const RESOLUTIONS: readonly ImageResolution[] = ['MatchSource', 'P2160', 'P1440', 'P1080', 'P720', 'P480', 'P360', 'P240', 'P144']

function useNamed<T>(key: string) {
  const api = useApi()
  return useQuery({
    queryKey: adminKey('libraries', 'named', key),
    staleTime: 0,
    retry: false,
    queryFn: async () => (await getSystemApi(api).getNamedConfiguration({ key })).data as unknown as T,
  })
}

export default function LibraryDefaultsPage() {
  const { t } = useTranslation()
  const api = useApi()
  const qc = useQueryClient()
  const system = useServerConfig()
  const metadata = useNamed<MetadataConfiguration>('metadata')
  const nfo = useNamed<XbmcMetadataOptions>('xbmcmetadata')
  const users = useUsersList()
  const cultures = useCultures()
  const countries = useCountries()
  const [saving, setSaving] = useState(false)
  // why the last save failed (the Save bar's "failed" state, K-Tables); cleared by the next try
  const [saveError, setSaveError] = useState<string | null>(null)
  const serverValue = useMemo((): DefaultsDraft | undefined => (system.data && metadata.data && nfo.data ? { system: system.data, metadata: metadata.data, nfo: nfo.data } : undefined), [system.data, metadata.data, nfo.data])
  const draft = useDraft<DefaultsDraft>(serverValue)
  const bar = <PageBar title={t('web_admin_defaults_title')} parent={{ label: t('web_admin_libraries_title'), to: nav.admin.libraries() }} />

  if ([system, metadata, nfo].some((q) => q.isError && isForbiddenError(q.error))) {
    return (
      <DashPage name="library-defaults">
        {bar}
        <AdminForbidden />
      </DashPage>
    )
  }
  if (!serverValue) {
    return (
      <DashPage name="library-defaults">
        {bar}
        {[system, metadata, nfo].some((q) => q.isError) ? <BlockError onRetry={() => void Promise.all([system.refetch(), metadata.refetch(), nfo.refetch()])} /> : <BlockLoading />}
      </DashPage>
    )
  }

  const v = draft.value
  const changedKeys = new Set(draft.changes.map((c) => `${String(c.path[0])}.${String(c.path[1])}`))
  const changed = (section: keyof DefaultsDraft, k: string) => changedKeys.has(`${section}.${k}`)
  const set = (section: keyof DefaultsDraft, k: string, value: unknown) => draft.set([section, k], value)
  const sw = (section: keyof DefaultsDraft, k: string, labelKey: string, checked: boolean | undefined) => (
    <SwitchRow key={k} field={k} label={t(labelKey)} checked={checked === true} onChange={(x) => set(section, k, x)} changed={changed(section, k)} />
  )
  const NAMES: Record<string, string> = {
    'metadata.UseFileCreationTimeForDateAdded': 'web_admin_defaults_date_added',
    'system.EnableFolderView': 'web_admin_defaults_folder_view',
    'system.DisplaySpecialsWithinSeasons': 'web_admin_defaults_specials',
    'system.EnableGroupingMoviesIntoCollections': 'web_admin_defaults_group_movies',
    'system.EnableGroupingShowsIntoCollections': 'web_admin_defaults_group_shows',
    'system.EnableExternalContentInSuggestions': 'web_admin_defaults_external',
    'system.DummyChapterDuration': 'web_admin_defaults_interval',
    'system.ChapterImageResolution': 'web_admin_defaults_resolution',
    'system.PreferredMetadataLanguage': 'web_admin_defaults_language_label',
    'system.MetadataCountryCode': 'web_admin_defaults_country',
    'nfo.UserId': 'web_admin_defaults_nfo_user',
    'nfo.SaveImagePathsInNfo': 'web_admin_defaults_nfo_image_paths',
    'nfo.EnablePathSubstitution': 'web_admin_defaults_nfo_substitution',
    'nfo.EnableExtraThumbsDuplication': 'web_admin_defaults_nfo_extrathumbs',
  }
  const names = [...changedKeys].map((k) => (NAMES[k] ? t(NAMES[k]) : k)).map((s) => s.charAt(0).toLocaleLowerCase() + s.slice(1))

  const save = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      const part = (section: keyof DefaultsDraft) => draft.changes.filter((c) => c.path[0] === section).map((c) => ({ path: c.path.slice(1), value: c.value }))
      if (part('system').length) await updateConfig<ServerConfiguration>(serverConfigResource(api), part('system'))
      if (part('metadata').length) await updateConfig<MetadataConfiguration>(namedConfigResource<MetadataConfiguration>(api, 'metadata'), part('metadata'))
      if (part('nfo').length) await updateConfig<XbmcMetadataOptions>(namedConfigResource<XbmcMetadataOptions>(api, 'xbmcmetadata'), part('nfo'))
      await Promise.all([qc.invalidateQueries({ queryKey: serverKeys.config() }), qc.invalidateQueries({ queryKey: adminKey('libraries', 'named') })])
      draft.reset()
      notice(t('web_admin_defaults_saved'))
    } catch (e) {
      setSaveError(describeAdminError(e))
    } finally {
      setSaving(false)
    }
  }

  const langOptions = (cultures.data ?? []).filter((c) => c.TwoLetterISOLanguageName).map((c) => ({ value: c.TwoLetterISOLanguageName!, label: c.DisplayName ?? c.TwoLetterISOLanguageName! }))
  const countryOptions = (countries.data ?? []).filter((c) => c.TwoLetterISORegionName).map((c) => ({ value: c.TwoLetterISORegionName!, label: c.DisplayName ?? c.TwoLetterISORegionName! }))
  const withCurrent = (opts: { value: string; label: string }[], current: string | null | undefined) => (current && !opts.some((o) => o.value === current) ? [...opts, { value: current, label: current }] : opts)

  return (
    <DashPage name="library-defaults">
      {bar}
      <PanelColumns
        start={
          <>
            <Panel name="display" title={t('web_admin_defaults_display')}>
              <div>
                <FormRow label={t('web_admin_defaults_date_added')} changed={changed('metadata', 'UseFileCreationTimeForDateAdded')} field="UseFileCreationTimeForDateAdded">
                  <Select
                    value={v.metadata.UseFileCreationTimeForDateAdded ? 'created' : 'scanned'}
                    onChange={(x) => set('metadata', 'UseFileCreationTimeForDateAdded', x === 'created')}
                    options={[
                      { value: 'scanned', label: t('web_admin_defaults_date_scanned') },
                      { value: 'created', label: t('web_admin_defaults_date_created') },
                    ]}
                    label={t('web_admin_defaults_date_added')}
                    width={360}
                  />
                </FormRow>
                {sw('system', 'EnableFolderView', 'web_admin_defaults_folder_view', v.system.EnableFolderView)}
                {sw('system', 'DisplaySpecialsWithinSeasons', 'web_admin_defaults_specials', v.system.DisplaySpecialsWithinSeasons)}
                {sw('system', 'EnableGroupingMoviesIntoCollections', 'web_admin_defaults_group_movies', v.system.EnableGroupingMoviesIntoCollections)}
                {sw('system', 'EnableGroupingShowsIntoCollections', 'web_admin_defaults_group_shows', v.system.EnableGroupingShowsIntoCollections)}
                {sw('system', 'EnableExternalContentInSuggestions', 'web_admin_defaults_external', v.system.EnableExternalContentInSuggestions)}
              </div>
            </Panel>
            <Panel name="chapters" title={t('web_admin_defaults_chapters')}>
              <div>
                <FormRow label={t('web_admin_defaults_interval')} help={t('web_admin_defaults_interval_help')} changed={changed('system', 'DummyChapterDuration')} field="DummyChapterDuration">
                  <NumberField value={v.system.DummyChapterDuration ?? 0} onChange={(n) => set('system', 'DummyChapterDuration', n ?? 0)} label={t('web_admin_defaults_interval')} min={0} max={36000} integer width={160} unit={t('web_admin_defaults_seconds')} />
                </FormRow>
                <FormRow label={t('web_admin_defaults_resolution')} changed={changed('system', 'ChapterImageResolution')} field="ChapterImageResolution">
                  <Select
                    value={v.system.ChapterImageResolution ?? 'MatchSource'}
                    onChange={(x) => set('system', 'ChapterImageResolution', x)}
                    options={RESOLUTIONS.map((r) => ({ value: r, label: r === 'MatchSource' ? t('web_admin_defaults_res_MatchSource') : `${r.slice(1)}p` }))}
                    label={t('web_admin_defaults_resolution')}
                    width={260}
                  />
                </FormRow>
              </div>
            </Panel>
          </>
        }
        end={
          <>
            <Panel name="language" title={t('web_admin_defaults_language')}>
              <div>
                <FormRow label={t('web_admin_defaults_language_label')} changed={changed('system', 'PreferredMetadataLanguage')} field="PreferredMetadataLanguage">
                  <Select value={v.system.PreferredMetadataLanguage ?? ''} onChange={(x) => set('system', 'PreferredMetadataLanguage', x)} options={withCurrent(langOptions, v.system.PreferredMetadataLanguage)} label={t('web_admin_defaults_language_label')} width={260} />
                </FormRow>
                <FormRow label={t('web_admin_defaults_country')} changed={changed('system', 'MetadataCountryCode')} field="MetadataCountryCode">
                  <Select value={v.system.MetadataCountryCode ?? ''} onChange={(x) => set('system', 'MetadataCountryCode', x)} options={withCurrent(countryOptions, v.system.MetadataCountryCode)} label={t('web_admin_defaults_country')} width={260} />
                </FormRow>
                <PanelNote>{t('web_admin_defaults_language_note')}</PanelNote>
              </div>
            </Panel>
            <Panel name="nfo" title={t('web_admin_defaults_nfo')}>
              <div>
                <FormRow label={t('web_admin_defaults_nfo_user')} changed={changed('nfo', 'UserId')} field="nfo-user">
                  <Select
                    value={v.nfo.UserId ?? ''}
                    onChange={(x) => set('nfo', 'UserId', x || null)}
                    options={[{ value: '', label: t('web_admin_defaults_nfo_none') }, ...(users.data ?? []).filter((u) => u.Id).map((u) => ({ value: u.Id!, label: u.Name ?? u.Id! }))]}
                    label={t('web_admin_defaults_nfo_user')}
                    width={260}
                  />
                </FormRow>
                {sw('nfo', 'SaveImagePathsInNfo', 'web_admin_defaults_nfo_image_paths', v.nfo.SaveImagePathsInNfo)}
                {sw('nfo', 'EnablePathSubstitution', 'web_admin_defaults_nfo_substitution', v.nfo.EnablePathSubstitution)}
                {sw('nfo', 'EnableExtraThumbsDuplication', 'web_admin_defaults_nfo_extrathumbs', v.nfo.EnableExtraThumbsDuplication)}
                <PanelNote>{t('web_admin_defaults_nfo_note')}</PanelNote>
              </div>
            </Panel>
          </>
        }
      />
      <SaveBar busy={saving} error={saveError} dirty={draft.dirty} changeCount={changedKeys.size} names={names} saving={saving} onSave={() => void save()} onDiscard={draft.reset} blocker={draft.blocker} />
    </DashPage>
  )
}
