// One library's admin page (design D, board P-Library): its folders, then General, Metadata and Actions beside Subtitles, Images and Extraction, one draft of the library's options with the Save/Discard bar, and Remove this library at the end.
import type { EmbeddedSubtitleOptions, ImageOption, ImageType, LibraryOptions, TypeOptions } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { nav } from '../../../app/nav'
import { notice } from '../ui/notices'
import { useApi } from '../../../api/session'
import { AdminConfirm } from '../ui/AdminConfirm'
import { getLibraryStructureApi } from '@jellyfin/sdk/lib/utils/api/library-structure-api'
import { updateConfig } from '../api/configQueue'
import {
  libraryKeys,
  libraryOptionsResource,
  updateNetworkPath,
  useAddFolder,
  useAvailableOptions,
  useCountries,
  useCultures,
  useLibraryCounts,
  useRefreshLibrary,
  useRemoveFolder,
  useRemoveLibrary,
  useRenameLibrary,
  useVirtualFolders,
  type PathInfo,
  type RefreshKind,
} from '../api/libraries'
import { useSystemInfo } from '../api/queries'
import { useFolderFetchers } from '../api/server'
import { describeAdminError } from '../api/useAdminMutation'
import { useDraft } from '../api/useDraft'
import { BlockEmpty, BlockError, BlockLoading } from '../overview/BlockStates'
import { normaliseId, shortNumber } from '../overview/statsModel'
import { isForbiddenError } from '../shell/gate'
import { AdminButton } from '../ui/AdminButton'
import { AdminForbidden } from '../ui/AdminForbidden'
import { CheckList } from '../ui/CheckList'
import { DangerStrip } from '../ui/DangerStrip'
import { FolderBrowser } from '../ui/FolderBrowser'
import { FormRow, RowAction, RowValue, SwitchRow } from '../ui/FormRow'
import { LineIcon } from '../ui/LineIcon'
import { RadioList } from '../ui/RadioList'
import { NumberField } from '../ui/NumberField'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelColumns, PanelNote } from '../ui/Panel'
import { ProviderList, type ProviderItem } from '../ui/ProviderList'
import { SaveBar } from '../ui/SaveBar'
import { Select } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import { LibraryPicturesDialog } from './LibraryPicturesDialog'
import styles from './Library.module.css'
import dialogStyles from './LibraryDialogs.module.css'
import { orderedProviders, typeKey } from './librariesModel'
import { AdminDialog } from '../ui/AdminDialog'

interface LibraryDraft {
  options: LibraryOptions
  /** Network share path per folder (10.11 only). */
  network: Record<string, string>
}

const EMBEDDED: readonly EmbeddedSubtitleOptions[] = ['AllowAll', 'AllowText', 'AllowImage', 'AllowNone']
/** Subtitle languages offered before "Add a language" (three-letter codes). */
const COMMON_LANGUAGES = ['eng', 'ger', 'fre', 'spa']
const REFRESH_DAYS = [0, 30, 60, 90]

/** The row label each changed option shows under in the Save bar. */
const CHANGE_LABELS: Partial<Record<keyof LibraryOptions, string>> = {
  Enabled: 'web_admin_library_enabled',
  PreferredMetadataLanguage: 'web_admin_library_language',
  MetadataCountryCode: 'web_admin_library_country',
  EnableRealtimeMonitor: 'web_admin_library_realtime',
  EnableAutomaticSeriesGrouping: 'web_admin_library_merge_series',
  EnableEmbeddedTitles: 'web_admin_library_embedded_titles',
  EnableEmbeddedExtrasTitles: 'web_admin_library_embedded_extras',
  EnableEmbeddedEpisodeInfos: 'web_admin_library_embedded_episodes',
  AutomaticallyAddToCollection: 'web_admin_library_add_to_collection',
  EnablePhotos: 'web_admin_library_photos',
  EnableLUFSScan: 'web_admin_library_lufs',
  SeasonZeroDisplayName: 'web_admin_library_season_zero',
  MetadataSavers: 'web_admin_library_savers',
  AutomaticRefreshIntervalDays: 'web_admin_library_refresh_interval',
  SaveLocalMetadata: 'web_admin_library_save_local',
  SaveLyricsWithMedia: 'web_admin_library_save_lyrics',
  SubtitleDownloadLanguages: 'web_admin_library_subtitle_languages',
  SubtitleFetcherOrder: 'web_admin_library_subtitle_fetchers',
  DisabledSubtitleFetchers: 'web_admin_library_subtitle_fetchers',
  RequirePerfectSubtitleMatch: 'web_admin_library_perfect_match',
  SkipSubtitlesIfAudioTrackMatches: 'web_admin_library_skip_audio',
  SkipSubtitlesIfEmbeddedSubtitlesPresent: 'web_admin_library_skip_embedded',
  AllowEmbeddedSubtitles: 'web_admin_library_embedded_subtitles',
  SaveSubtitlesWithMedia: 'web_admin_library_save_subtitles',
  EnableChapterImageExtraction: 'web_admin_library_chapters',
  ExtractChapterImagesDuringLibraryScan: 'web_admin_library_chapters_scan',
  EnableTrickplayImageExtraction: 'web_admin_library_trickplay',
  ExtractTrickplayImagesDuringLibraryScan: 'web_admin_library_trickplay_scan',
  SaveTrickplayWithMedia: 'web_admin_library_trickplay_with_media',
  MediaSegmentProviderOrder: 'web_admin_library_segments',
  DisabledMediaSegmentProviders: 'web_admin_library_segments',
}

export default function LibraryPage() {
  const { t, i18n } = useTranslation()
  const params = useParams()
  const itemId = normaliseId(params.itemId) ?? ''
  const api = useApi()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const folders = useVirtualFolders()
  const info = useSystemInfo()
  const folder = folders.data?.find((f) => normaliseId(f.ItemId) === itemId)
  const type = folder?.CollectionType ?? null
  const available = useAvailableOptions(type)
  const counts = useLibraryCounts(folder ? [folder] : undefined)
  const cultures = useCultures()
  const countries = useCountries()
  const rename = useRenameLibrary()
  const addFolder = useAddFolder()
  const removeFolder = useRemoveFolder()
  const removeLibrary = useRemoveLibrary()
  const refresh = useRefreshLibrary()
  const fetchers = useFolderFetchers()
  const [saving, setSaving] = useState(false)
  // why the last save failed (the Save bar's "failed" state, K-Tables); cleared by the next try
  const [saveError, setSaveError] = useState<string | null>(null)
  const [newName, setNewName] = useState<string | null>(null)
  const [metaType, setMetaType] = useState<string | null>(null)
  const [imageType, setImageType] = useState<string | null>(null)
  const [refreshKind, setRefreshKind] = useState<RefreshKind>('missing')
  const [refreshImages, setRefreshImages] = useState<string[]>([])
  const [dialog, setDialog] = useState<null | 'scan' | 'refresh' | 'addFolder' | 'remove' | 'rename' | 'pictures'>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [renaming, setRenaming] = useState(false)

  const serverValue = useMemo((): LibraryDraft | undefined => {
    if (!folder?.LibraryOptions) return undefined
    const network: Record<string, string> = {}
    for (const p of (folder.LibraryOptions.PathInfos ?? []) as PathInfo[]) if (p.Path) network[p.Path] = p.NetworkPath ?? ''
    return { options: folder.LibraryOptions, network }
  }, [folder])
  const draft = useDraft<LibraryDraft>(serverValue)

  if (folders.isError && !folders.data) {
    return (
      <DashPage name="library">
        <PageBar title={t('web_admin_libraries_title')} parent={{ label: t('web_admin_libraries_title'), to: nav.admin.libraries() }} />
        {isForbiddenError(folders.error) ? <AdminForbidden /> : <BlockError onRetry={() => void folders.refetch()} />}
      </DashPage>
    )
  }
  if (renaming) {
    return (
      <DashPage name="library">
        <PageBar title={newName ?? '…'} parent={{ label: t('web_admin_libraries_title'), to: nav.admin.libraries() }} />
        <BlockLoading />
      </DashPage>
    )
  }
  if (!folders.data || !serverValue || !folder) {
    return (
      <DashPage name="library">
        <PageBar title={folders.data ? t('web_admin_libraries_title') : '…'} parent={{ label: t('web_admin_libraries_title'), to: nav.admin.libraries() }} />
        {folders.data ? <PanelNote>{t('web_admin_library_not_found')}</PanelNote> : <BlockLoading />}
      </DashPage>
    )
  }

  const name = folder.Name ?? ''
  const o = draft.value.options
  const lang = i18n.language
  const changedPaths = draft.changes.map((c) => c.path)
  const changedKeys = new Set(changedPaths.map((p) => String(p[0] === 'options' ? p[1] : 'network')))
  const changed = (k: keyof LibraryOptions | 'network') => changedKeys.has(k)
  const setO = <K extends keyof LibraryOptions>(k: K, v: LibraryOptions[K]) => draft.set(['options', k], v)
  const sw = (k: keyof LibraryOptions, labelKey: string, indent = false) => (
    <SwitchRow key={k} field={k} label={t(labelKey)} checked={o[k] === true} onChange={(v) => setO(k, v as never)} changed={changed(k)} indent={indent} />
  )
  const isShows = type === 'tvshows'
  const isMusic = type === 'music'
  const isBooks = type === 'books'
  const c = counts.data?.get(itemId)
  const locations = folder.Locations ?? []
  const pathInfos = (o.PathInfos ?? []) as PathInfo[]
  // network share paths exist up to Jellyfin 10.x (12 dropped them); 10.11 leaves empty ones out of its answers
  const supportsNetwork = Number((info.data?.Version ?? '10').split('.')[0]) < 12 || pathInfos.some((p) => 'NetworkPath' in p)
  const sub = [t(typeKey(type)), t('web_admin_libraries_tile_folders', { count: locations.length, p1: locations.length }), c ? t(`web_admin_libraries_kind_${c.mainKind}`, { count: c.main, p1: shortNumber(c.main, lang) }) : null, c?.episodes != null ? t('web_admin_libraries_kind_episodes', { count: c.episodes, p1: shortNumber(c.episodes, lang) }) : null]
    .filter(Boolean)
    .join(' · ')

  // ---- type options (metadata and image fetchers per item type) -----------------------------------------
  const typeList = (available.data?.TypeOptions ?? []).filter((x) => x.Type)
  const mType = metaType ?? typeList.find((x) => (x.MetadataFetchers?.length ?? 0) > 0)?.Type ?? typeList[0]?.Type ?? null
  const iType = imageType ?? typeList.find((x) => (x.ImageFetchers?.length ?? 0) > 0)?.Type ?? typeList[0]?.Type ?? null
  const typeOptions = (tp: string | null): TypeOptions => (o.TypeOptions ?? []).find((x) => x.Type === tp) ?? { Type: tp }
  const setTypeOptions = (tp: string, patch: Partial<TypeOptions>) => {
    const list = [...(o.TypeOptions ?? [])]
    const i = list.findIndex((x) => x.Type === tp)
    const next = { ...(i >= 0 ? list[i] : { Type: tp }), ...patch }
    if (i >= 0) list[i] = next
    else list.push(next)
    setO('TypeOptions', list)
  }
  const fetcherItems = (tp: string | null, kind: 'Metadata' | 'Image'): ProviderItem[] => {
    const avail = typeList.find((x) => x.Type === tp)
    const names = ((kind === 'Metadata' ? avail?.MetadataFetchers : avail?.ImageFetchers) ?? []).map((f) => f.Name ?? '').filter(Boolean)
    const saved = (o.TypeOptions ?? []).find((x) => x.Type === tp)
    const enabled = kind === 'Metadata' ? saved?.MetadataFetchers : saved?.ImageFetchers
    const order = kind === 'Metadata' ? saved?.MetadataFetcherOrder : saved?.ImageFetcherOrder
    // no saved choice for this item type: the server uses the fetchers that are on by default
    const defaults = ((kind === 'Metadata' ? avail?.MetadataFetchers : avail?.ImageFetchers) ?? []).filter((f) => f.DefaultEnabled).map((f) => f.Name ?? '')
    return orderedProviders(names, order, (n) => (enabled ?? defaults).includes(n))
  }
  const setFetchers = (tp: string, kind: 'Metadata' | 'Image', items: ProviderItem[]) =>
    setTypeOptions(tp, kind === 'Metadata' ? { MetadataFetchers: items.filter((x) => x.on).map((x) => x.name), MetadataFetcherOrder: items.map((x) => x.name) } : { ImageFetchers: items.filter((x) => x.on).map((x) => x.name), ImageFetcherOrder: items.map((x) => x.name) })
  const imageOption = (tp: string | null, img: ImageType): ImageOption | undefined => typeOptions(tp).ImageOptions?.find((x) => x.Type === img) ?? typeList.find((x) => x.Type === tp)?.DefaultImageOptions?.find((x) => x.Type === img)
  const setImageOption = (tp: string, img: ImageType, patch: Partial<ImageOption>) => {
    const current = typeOptions(tp).ImageOptions ?? typeList.find((x) => x.Type === tp)?.DefaultImageOptions ?? []
    const has = current.some((x) => x.Type === img)
    setTypeOptions(tp, { ImageOptions: has ? current.map((x) => (x.Type === img ? { ...x, ...patch } : x)) : [...current, { Type: img, Limit: 0, MinWidth: 0, ...patch }] })
  }
  const supports = (tp: string | null, img: ImageType) => (typeList.find((x) => x.Type === tp)?.SupportedImageTypes ?? []).includes(img)
  const typeSelect = (value: string | null, onChange: (v: string) => void, kind: 'Metadata' | 'Image', label: string) => (
    <Select
      value={value ?? ''}
      onChange={onChange}
      options={typeList.filter((x) => ((kind === 'Metadata' ? x.MetadataFetchers : x.ImageFetchers)?.length ?? 0) > 0).map((x) => ({ value: x.Type!, label: t(`web_admin_library_type_${x.Type}`, { defaultValue: x.Type! }) }))}
      label={label}
      width={160}
    />
  )
  const listProviders = (avail: readonly { Name?: string | null }[] | null | undefined, order: string[] | null | undefined, disabled: string[] | null | undefined) =>
    orderedProviders(
      (avail ?? []).map((x) => x.Name ?? '').filter(Boolean),
      order,
      (n) => !(disabled ?? []).includes(n),
    )
  const moveLabels = { upLabel: (n: string) => t('web_admin_library_move_up', { p1: n }), downLabel: (n: string) => t('web_admin_library_move_down', { p1: n }) }

  // ---- languages -------------------------------------------------------------------------------------
  const cultureName = (code: string) => cultures.data?.find((cu) => cu.ThreeLetterISOLanguageName === code || (cu.ThreeLetterISOLanguageNames ?? []).includes(code))?.DisplayName ?? code
  const chosenLangs = o.SubtitleDownloadLanguages ?? []
  const shownLangs = [...new Set([...COMMON_LANGUAGES, ...chosenLangs])]
  const langOptions = [
    { value: '', label: t('web_admin_library_server_default') },
    ...(cultures.data ?? []).filter((cu) => cu.TwoLetterISOLanguageName).map((cu) => ({ value: cu.TwoLetterISOLanguageName!, label: cu.DisplayName ?? cu.TwoLetterISOLanguageName! })),
  ]
  const countryOptions = [
    { value: '', label: t('web_admin_library_server_default') },
    ...(countries.data ?? []).filter((co) => co.TwoLetterISORegionName).map((co) => ({ value: co.TwoLetterISORegionName!, label: co.DisplayName ?? co.TwoLetterISORegionName! })),
  ]

  const save = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      const optionChanges = draft.changes.filter((ch) => ch.path[0] === 'options').map((ch) => ({ path: ch.path.slice(1), value: ch.value }))
      if (optionChanges.length) await updateConfig<LibraryOptions>(libraryOptionsResource(api, folder.ItemId ?? itemId), optionChanges)
      for (const ch of draft.changes.filter((x) => x.path[0] === 'network')) {
        const path = String(ch.path[1])
        await updateNetworkPath(api, name, path, String(ch.value ?? ''))
      }
      await qc.invalidateQueries({ queryKey: libraryKeys.folders() })
      draft.reset()
      notice(t('web_admin_library_saved'))
    } catch (e) {
      setSaveError(describeAdminError(e))
    } finally {
      setSaving(false)
    }
  }

  const nameValue = newName ?? name
  const nameTaken = nameValue.trim() !== name && (folders.data ?? []).some((f) => (f.Name ?? '').toLocaleLowerCase() === nameValue.trim().toLocaleLowerCase())
  const doRename = () => {
    // the old id goes away at once: the page waits instead of saying "not found"
    setRenaming(true)
    rename.mutate(
      { name, newName: nameValue.trim() },
      {
        onError: () => setRenaming(false),
        onSuccess: async () => {
          // a renamed library gets a new id once the server has scanned it (about 2 s): wait for it, then follow
          const target = nameValue.trim()
          let id: string | null = null
          for (let i = 0; i < 15 && !id; i++) {
            await new Promise((r) => setTimeout(r, 1000))
            try {
              const fresh = await getLibraryStructureApi(api).getVirtualFolders()
              id = normaliseId(fresh.data.find((f) => f.Name === target)?.ItemId)
            } catch {
              // the list answers 404 for a moment while the server refreshes: ask again
            }
          }
          await qc.invalidateQueries({ queryKey: libraryKeys.folders() })
          setRenaming(false)
          setDialog(null)
          setNewName(null)
          notice(t('web_admin_library_renamed'))
          navigate(id ? nav.admin.library(id) : nav.admin.libraries(), { replace: true })
        },
      },
    )
  }
  const changeNames = [...changedKeys].map((k) => {
    const key = k === 'network' ? 'web_admin_library_change_network' : k === 'TypeOptions' ? 'web_admin_library_change_metadata' : CHANGE_LABELS[k as keyof LibraryOptions]
    const text = key ? t(key) : k
    return text.charAt(0).toLocaleLowerCase() + text.slice(1)
  })

  return (
    <DashPage name="library">
      <PageBar
        title={name}
        parent={{ label: t('web_admin_libraries_title'), to: nav.admin.libraries() }}
        sub={sub}
        end={
          <>
            <AdminButton kind="text" to={nav.itemEdit(folder.ItemId ?? itemId)} data-admin-action="edit-library">
              <LineIcon name="edit" />
              {t('web_admin_library_edit')}
            </AdminButton>
            <AdminButton kind="text" onClick={() => setDialog('scan')} disabled={refresh.isPending} data-admin-action="scan-library">
              <LineIcon name="refresh" />
              {t('web_admin_library_scan')}
            </AdminButton>
          </>
        }
      />

      <Panel
        name="folders"
        title={t('web_admin_library_folders')}
        end={
          <AdminButton kind="text" onClick={() => setDialog('addFolder')} className={styles.headAction} data-admin-action="add-folder">
            <LineIcon name="plus" />
            {t('web_admin_library_add_folder')}
          </AdminButton>
        }
      >
        {locations.length === 0 ? (
          <BlockEmpty text={t('web_admin_libraries_no_folders_yet')} />
        ) : (
          <div className={styles.folders} role="table" aria-label={t('web_admin_library_folders')}>
            <div className={styles.folderHead} role="row">
              <span role="columnheader">{t('web_admin_libraries_folder')}</span>
              {supportsNetwork && <span role="columnheader">{t('web_admin_libraries_network_path_optional')}</span>}
            </div>
            {locations.map((loc) => (
              <div key={loc} className={styles.folderRow} role="row" data-admin-folder={loc} data-admin-row>
                <span role="cell" className={styles.mono} dir="ltr">
                  {loc}
                </span>
                {supportsNetwork && (
                  <span role="cell">
                    <TextInput value={draft.value.network[loc] ?? ''} onChange={(v) => draft.set(['network', loc], v)} label={t('web_admin_libraries_network_path')} width={260} mono />
                  </span>
                )}
                <span role="cell" className={styles.folderEnd}>
                  <RowAction danger onClick={() => setRemoving(loc)} name="remove-folder">
                    {t('web_admin_libraries_remove')}
                  </RowAction>
                </span>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <PanelColumns
        start={
          <>
            <Panel name="general" title={t('web_admin_library_general')}>
              <div>
                <FormRow label={t('web_admin_library_content_type')}>
                  <RowValue>{t('web_admin_library_set_when_added', { p1: t(typeKey(type)) })}</RowValue>
                </FormRow>
                <FormRow label={t('web_admin_library_display_name')} field="name">
                  <RowValue>{name}</RowValue>
                  <RowAction
                    onClick={() => {
                      setNewName(name)
                      setDialog('rename')
                    }}
                    disabled={rename.isPending || renaming}
                    name="rename"
                  >
                    {t('web_admin_library_rename')}
                  </RowAction>
                </FormRow>
                {sw('Enabled', 'web_admin_library_enabled')}
                <FormRow label={t('web_admin_library_language')} changed={changed('PreferredMetadataLanguage')} field="PreferredMetadataLanguage">
                  <Select value={o.PreferredMetadataLanguage ?? ''} onChange={(v) => setO('PreferredMetadataLanguage', v || null)} options={langOptions} label={t('web_admin_library_language')} width={260} />
                </FormRow>
                <FormRow label={t('web_admin_library_country')} changed={changed('MetadataCountryCode')} field="MetadataCountryCode">
                  <Select value={o.MetadataCountryCode ?? ''} onChange={(v) => setO('MetadataCountryCode', v || null)} options={countryOptions} label={t('web_admin_library_country')} width={260} />
                </FormRow>
                {sw('EnableRealtimeMonitor', 'web_admin_library_realtime')}
                {isShows && sw('EnableAutomaticSeriesGrouping', 'web_admin_library_merge_series')}
                {!isMusic && !isBooks && sw('EnableEmbeddedTitles', 'web_admin_library_embedded_titles')}
                {!isMusic && !isBooks && sw('EnableEmbeddedExtrasTitles', 'web_admin_library_embedded_extras')}
                {isShows && sw('EnableEmbeddedEpisodeInfos', 'web_admin_library_embedded_episodes')}
                {type === 'movies' && sw('AutomaticallyAddToCollection', 'web_admin_library_add_to_collection')}
                {type === 'homevideos' && sw('EnablePhotos', 'web_admin_library_photos')}
                {isMusic && sw('EnableLUFSScan', 'web_admin_library_lufs')}
                {isShows && (
                  <FormRow label={t('web_admin_library_season_zero')} changed={changed('SeasonZeroDisplayName')} field="SeasonZeroDisplayName">
                    <TextInput value={o.SeasonZeroDisplayName ?? ''} onChange={(v) => setO('SeasonZeroDisplayName', v)} label={t('web_admin_library_season_zero')} width={180} maxLength={64} />
                  </FormRow>
                )}
              </div>
            </Panel>
            <Panel name="metadata" title={t('web_admin_library_metadata')}>
              <div>
                {mType && (
                  <>
                    <FormRow label={t('web_admin_library_metadata_for')} changed={changed('TypeOptions')} field="metadata-type">
                      {typeSelect(mType, setMetaType, 'Metadata', t('web_admin_library_metadata_for'))}
                    </FormRow>
                    <ProviderList items={fetcherItems(mType, 'Metadata')} onChange={(items) => setFetchers(mType, 'Metadata', items)} label={t('web_admin_library_metadata_for')} {...moveLabels} />
                  </>
                )}
                <FormRow label={t('web_admin_library_savers')} changed={changed('MetadataSavers')} field="MetadataSavers">
                  {(available.data?.MetadataSavers?.length ?? 0) === 0 ? (
                    <RowValue>{t('web_admin_library_none_available')}</RowValue>
                  ) : (
                    <CheckList items={(available.data?.MetadataSavers ?? []).map((s) => ({ value: s.Name ?? '', label: s.Name ?? '' }))} value={o.MetadataSavers ?? []} onChange={(v) => setO('MetadataSavers', v)} label={t('web_admin_library_savers')} />
                  )}
                </FormRow>
                <FormRow label={t('web_admin_library_refresh_interval')} changed={changed('AutomaticRefreshIntervalDays')} field="AutomaticRefreshIntervalDays">
                  <Select
                    value={String(o.AutomaticRefreshIntervalDays ?? 0)}
                    onChange={(v) => setO('AutomaticRefreshIntervalDays', Number(v))}
                    options={[...new Set([...REFRESH_DAYS, o.AutomaticRefreshIntervalDays ?? 0])].map((d) => ({ value: String(d), label: d === 0 ? t('web_admin_library_never') : t('web_admin_library_every_days', { count: d }) }))}
                    label={t('web_admin_library_refresh_interval')}
                    width={160}
                  />
                </FormRow>
                {sw('SaveLocalMetadata', 'web_admin_library_save_local')}
                {isMusic && sw('SaveLyricsWithMedia', 'web_admin_library_save_lyrics')}
              </div>
            </Panel>
            <Panel name="actions" title={t('web_admin_library_actions')}>
              <div>
                <FormRow label={t('web_admin_library_refresh')} field="refresh">
                  <RowAction
                    onClick={() => {
                      setRefreshKind('missing')
                      setRefreshImages([])
                      setDialog('refresh')
                    }}
                    disabled={refresh.isPending}
                    name="refresh"
                  >
                    {t('web_admin_library_refresh_open')}
                  </RowAction>
                </FormRow>
                <FormRow label={t('web_admin_library_pictures')} field="pictures">
                  <RowAction onClick={() => setDialog('pictures')} name="pictures">
                    {t('web_admin_library_pictures_edit')}
                  </RowAction>
                </FormRow>
              </div>
            </Panel>
          </>
        }
        end={
          <>
            {!isMusic && !isBooks && (
              <Panel name="subtitles" title={t('web_admin_library_subtitles')}>
                <div>
                  <FormRow label={t('web_admin_library_subtitle_languages')} changed={changed('SubtitleDownloadLanguages')} field="SubtitleDownloadLanguages" />
                  <div className={styles.langs}>
                    <CheckList items={shownLangs.map((code) => ({ value: code, label: cultureName(code) }))} value={chosenLangs} onChange={(v) => setO('SubtitleDownloadLanguages', v)} label={t('web_admin_library_subtitle_languages')} />
                    <Select
                      value=""
                      onChange={(v) => v && setO('SubtitleDownloadLanguages', [...new Set([...chosenLangs, v])])}
                      options={[{ value: '', label: `+ ${t('web_admin_library_choose_languages')}` }, ...(cultures.data ?? []).filter((cu) => cu.ThreeLetterISOLanguageName && !shownLangs.includes(cu.ThreeLetterISOLanguageName)).map((cu) => ({ value: cu.ThreeLetterISOLanguageName!, label: cu.DisplayName ?? '' }))]}
                      label={t('web_admin_library_choose_languages')}
                      width={160}
                    />
                  </div>
                  {(available.data?.SubtitleFetchers?.length ?? 0) > 0 ? (
                    <>
                      <FormRow label={t('web_admin_library_subtitle_fetchers')} changed={changed('SubtitleFetcherOrder') || changed('DisabledSubtitleFetchers')} field="subtitle-fetchers" />
                      <ProviderList
                        items={listProviders(available.data?.SubtitleFetchers, o.SubtitleFetcherOrder, o.DisabledSubtitleFetchers)}
                        onChange={(items) => {
                          setO('SubtitleFetcherOrder', items.map((x) => x.name))
                          setO('DisabledSubtitleFetchers', items.filter((x) => !x.on).map((x) => x.name))
                        }}
                        label={t('web_admin_library_subtitle_fetchers')}
                        {...moveLabels}
                      />
                    </>
                  ) : (
                    <FormRow label={t('web_admin_library_subtitle_fetchers')}>
                      <RowValue>{t('web_admin_library_none_available')}</RowValue>
                    </FormRow>
                  )}
                  {sw('RequirePerfectSubtitleMatch', 'web_admin_library_perfect_match')}
                  {sw('SkipSubtitlesIfAudioTrackMatches', 'web_admin_library_skip_audio')}
                  {sw('SkipSubtitlesIfEmbeddedSubtitlesPresent', 'web_admin_library_skip_embedded')}
                  <FormRow label={t('web_admin_library_embedded_subtitles')} changed={changed('AllowEmbeddedSubtitles')} field="AllowEmbeddedSubtitles">
                    <Select value={o.AllowEmbeddedSubtitles ?? 'AllowAll'} onChange={(v) => setO('AllowEmbeddedSubtitles', v as EmbeddedSubtitleOptions)} options={EMBEDDED.map((e) => ({ value: e, label: t(`web_admin_library_embedded_${e}`) }))} label={t('web_admin_library_embedded_subtitles')} width={160} />
                  </FormRow>
                  {sw('SaveSubtitlesWithMedia', 'web_admin_library_save_subtitles')}
                </div>
              </Panel>
            )}
            {iType && (
              <Panel name="images" title={t('web_admin_library_images')}>
                <div>
                  <FormRow label={t('web_admin_library_images_for')} field="image-type">
                    {typeSelect(iType, setImageType, 'Image', t('web_admin_library_images_for'))}
                  </FormRow>
                  <ProviderList items={fetcherItems(iType, 'Image')} onChange={(items) => setFetchers(iType, 'Image', items)} label={t('web_admin_library_images_for')} {...moveLabels} />
                  {supports(iType, 'Backdrop') && (
                    <>
                      <FormRow label={t('web_admin_library_backdrops')} field="backdrop-limit">
                        <NumberField value={imageOption(iType, 'Backdrop')?.Limit ?? 0} onChange={(n) => setImageOption(iType, 'Backdrop', { Limit: n ?? 0 })} label={t('web_admin_library_backdrops')} min={0} max={20} integer width={160} />
                      </FormRow>
                      <FormRow label={t('web_admin_library_backdrop_width')} field="backdrop-width">
                        <NumberField value={imageOption(iType, 'Backdrop')?.MinWidth ?? 0} onChange={(n) => setImageOption(iType, 'Backdrop', { MinWidth: n ?? 0 })} label={t('web_admin_library_backdrop_width')} min={0} max={8000} integer width={160} unit={t('web_admin_library_px')} />
                      </FormRow>
                    </>
                  )}
                  {supports(iType, 'Screenshot') && (
                    <FormRow label={t('web_admin_library_screenshots')} field="screenshot-limit">
                      <NumberField value={imageOption(iType, 'Screenshot')?.Limit ?? 0} onChange={(n) => setImageOption(iType, 'Screenshot', { Limit: n ?? 0 })} label={t('web_admin_library_screenshots')} min={0} max={20} integer width={160} />
                    </FormRow>
                  )}
                </div>
              </Panel>
            )}
            {!isBooks && (
              <Panel name="extraction" title={t('web_admin_library_extraction')}>
                <div>
                  {!isMusic && (
                    <>
                      {sw('EnableChapterImageExtraction', 'web_admin_library_chapters')}
                      {sw('ExtractChapterImagesDuringLibraryScan', 'web_admin_library_chapters_scan', true)}
                      {sw('EnableTrickplayImageExtraction', 'web_admin_library_trickplay')}
                      {sw('ExtractTrickplayImagesDuringLibraryScan', 'web_admin_library_trickplay_scan', true)}
                      {sw('SaveTrickplayWithMedia', 'web_admin_library_trickplay_with_media', true)}
                    </>
                  )}
                  {(available.data?.MediaSegmentProviders?.length ?? 0) > 0 && (
                    <>
                      <FormRow label={t('web_admin_library_segments')} changed={changed('MediaSegmentProviderOrder') || changed('DisabledMediaSegmentProviders')} field="segments" />
                      <ProviderList
                        items={listProviders(available.data?.MediaSegmentProviders, o.MediaSegmentProviderOrder, o.DisabledMediaSegmentProviders)}
                        onChange={(items) => {
                          setO('MediaSegmentProviderOrder', items.map((x) => x.name))
                          setO('DisabledMediaSegmentProviders', items.filter((x) => !x.on).map((x) => x.name))
                        }}
                        label={t('web_admin_library_segments')}
                        {...moveLabels}
                      />
                    </>
                  )}
                </div>
              </Panel>
            )}
          </>
        }
      />

      <DangerStrip name="remove-library" title={t('web_admin_library_remove_title')} body={t('web_admin_library_remove_body')} action={t('web_admin_library_remove_action')} onAction={() => setDialog('remove')} />

      <SaveBar busy={saving} error={saveError} dirty={draft.dirty} changeCount={changedKeys.size} names={changeNames} saving={saving} onSave={() => void save()} onDiscard={draft.reset} blocker={draft.blocker} />

      <AdminConfirm
        open={dialog === 'scan'}
        title={t('web_admin_library_scan_title', { p1: name })}
        body={t('web_admin_library_scan_body')}
        cancelLabel={t('web_admin_libraries_cancel')}
        confirmLabel={t('web_admin_libraries_scan')}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null)
          refresh.mutate({ itemId: folder.ItemId ?? itemId, kind: 'scan' }, { onSuccess: () => notice(t('web_admin_library_scan_started'), { kind: 'info' }) })
        }}
      />
      <AdminConfirm
        open={dialog === 'refresh'}
        title={t('web_admin_library_refresh_dialog_title', { p1: name })}
        cancelLabel={t('web_admin_libraries_cancel')}
        confirmLabel={t('web_admin_library_refresh_go')}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null)
          refresh.mutate(
            { itemId: folder.ItemId ?? itemId, kind: refreshKind, replaceImages: refreshImages.includes('images'), replaceTrickplay: refreshImages.includes('trickplay') },
            { onSuccess: () => notice(t('web_admin_library_refresh_started'), { kind: 'info' }) },
          )
        }}
        marker="admin-refresh-library"
      >
        <RadioList
          items={[
            { value: 'scan', label: t('web_admin_library_refresh_scan') },
            { value: 'missing', label: t('web_admin_library_refresh_missing') },
            { value: 'replaceMetadata', label: t('web_admin_library_refresh_replace_metadata') },
          ]}
          value={refreshKind}
          onChange={(v) => setRefreshKind(v as RefreshKind)}
          label={t('web_admin_library_refresh')}
        />
        <div className={styles.dialogRule} />
        <CheckList
          column
          items={[
            { value: 'images', label: t('web_admin_library_refresh_replace_existing_images'), disabled: refreshKind === 'scan' },
            { value: 'trickplay', label: t('web_admin_library_refresh_replace_trickplay'), disabled: refreshKind === 'scan' },
          ]}
          value={refreshImages}
          onChange={setRefreshImages}
          label={t('web_admin_library_refresh_images_label')}
        />
        <p className={styles.dialogNote}>{t('web_admin_library_refresh_note')}</p>
      </AdminConfirm>
      <AdminConfirm
        open={removing != null}
        tone="danger"
        title={t('web_admin_library_remove_folder_title', { p1: removing ?? '', p2: name })}
        body={t('web_admin_library_remove_folder_body')}
        cancelLabel={t('web_admin_libraries_cancel')}
        confirmLabel={t('web_admin_library_remove_folder_confirm')}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const path = removing
          setRemoving(null)
          if (path) removeFolder.mutate({ library: name, path }, { onSuccess: () => notice(t('web_admin_library_folder_removed')) })
        }}
      />
      <AdminDialog
        open={dialog === 'rename'}
        onClose={() => {
          setDialog(null)
          if (!renaming) setNewName(null)
        }}
        title={t('web_admin_library_rename_title', { p1: name })}
        busy={renaming}
        marker="admin-rename-library"
        buttons={
          <>
            <AdminButton
              kind="text"
              disabled={renaming}
              onClick={() => {
                setDialog(null)
                setNewName(null)
              }}
            >
              {t('web_admin_libraries_cancel')}
            </AdminButton>
            <AdminButton
              kind="primary"
              loading={renaming}
              disabled={nameTaken || nameValue.trim() === '' || nameValue.trim() === name}
              onClick={doRename}
              data-admin-rename-library-go
            >
              {t('web_admin_library_rename_go')}
            </AdminButton>
          </>
        }
      >
        <label className={styles.dialogField}>
          <span className={styles.dialogLabel}>{t('web_admin_library_new_name')}</span>
          <TextInput value={nameValue} onChange={setNewName} label={t('web_admin_library_new_name')} width="full" invalid={nameTaken || nameValue.trim() === ''} maxLength={80} autoFocus name="library-name" />
          {nameTaken && <span className={styles.error}>{t('web_admin_libraries_name_taken')}</span>}
        </label>
        <p className={styles.dialogWarn}>
          <LineIcon name="warn" size={18} />
          <span>{t('web_admin_library_rename_scan_note')}</span>
        </p>
      </AdminDialog>
      <LibraryPicturesDialog open={dialog === 'pictures'} itemId={folder.ItemId ?? null} name={name} onClose={() => setDialog(null)} />
      <AdminConfirm
        open={dialog === 'remove'}
        tone="danger"
        title={t('web_admin_library_remove_confirm_title', { p1: name })}
        body={t('web_admin_library_remove_confirm_body')}
        cancelLabel={t('web_admin_libraries_cancel')}
        confirmLabel={t('web_admin_library_remove_action')}
        typedConfirm={{ phrase: name, label: t('web_admin_library_remove_type', { p1: name }) }}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null)
          removeLibrary.mutate(name, {
            onSuccess: () => {
              draft.reset()
              notice(t('web_admin_library_removed', { p1: name }))
              navigate(nav.admin.libraries(), { replace: true })
            },
          })
        }}
      />
      <AdminDialog open={dialog === 'addFolder'} onClose={() => setDialog(null)} label={t('web_admin_library_add_folder')} size="wide">
        {dialog === 'addFolder' && (
          <div className={dialogStyles.dialog} data-admin-add-folder>
            <h2 className={dialogStyles.title}>{t('web_admin_library_add_folder_to', { p1: name })}</h2>
            <FolderBrowser
              fetchDirectory={fetchers.fetchDirectory}
              fetchDrives={fetchers.fetchDrives}
              initialPath={locations[0] ? (locations[0].replace(/[\\/][^\\/]*$/, '') || '/') : ''}
              networkPath={supportsNetwork}
              actionLabel={t('web_admin_libraries_add_folder')}
              onCancel={() => setDialog(null)}
              onPick={(path, networkPath) => {
                setDialog(null)
                addFolder.mutate({ library: name, path, networkPath }, { onSuccess: () => notice(t('web_admin_library_folder_added')) })
              }}
            />
          </div>
        )}
      </AdminDialog>
    </DashPage>
  )
}
