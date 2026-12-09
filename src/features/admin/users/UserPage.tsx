// One user's admin page (design D, board P-User): four tiles, then Profile, Playback and Content limits beside Permissions, Library access and Sign-in, all on one draft with the Save/Discard bar; password, picture and delete act at once, each asking first where it matters.
import { useQueryClient } from '@tanstack/react-query'
import type { AccessSchedule, SyncPlayUserAccessType, UnratedItem, UserPolicy } from '@jellyfin/sdk/lib/generated-client/models'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { nav } from '../../../app/nav'
import { notice } from '../ui/notices'
import { useApi, useSession } from '../../../api/session'
import { AdminConfirm } from '../ui/AdminConfirm'
import { RemovableChip } from '../ui/RemovableChip'
import { useRecentlyWatched } from '../api/lastWatched'
import { useDraft } from '../api/useDraft'
import { useStatsEvents, useStatsLibraries, useStatsSource } from '../api/statsQueries'
import { describeAdminError } from '../api/useAdminMutation'
import { saveUser, useAuthProviders, useChannels, useDeleteUser, useParentalRatings, useRemoveUserPicture, useSetAdministrator, useUploadUserPicture, useUser, useUserDevices, usersKeys } from '../api/users'
import { BlockEmpty, BlockError, BlockLoading } from '../overview/BlockStates'
import { relativeTime } from '../overview/overviewModel'
import { normaliseId, shortNumber } from '../overview/statsModel'
import { useNow } from '../overview/useNow'
import { isForbiddenError } from '../shell/gate'
import { AdminButton } from '../ui/AdminButton'
import { AdminForbidden } from '../ui/AdminForbidden'
import { CheckList } from '../ui/CheckList'
import { DangerStrip } from '../ui/DangerStrip'
import { FormRow, RowAction, RowValue, SwitchRow } from '../ui/FormRow'
import { NumberField } from '../ui/NumberField'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelColumns, PanelNote } from '../ui/Panel'
import { PersonSettingsPanel } from '../settingsDefaults/PersonSettingsPanel'
import { SaveBar } from '../ui/SaveBar'
import { Select } from '../ui/Select'
import { StatTile, StatTiles, TileIcon } from '../ui/StatTile'
import { TagRow } from '../ui/TagRow'
import { TextInput } from '../ui/TextInput'
import { useLockoutEnforced } from './lockout'
import { PictureDialog } from './PictureDialog'
import { AddHoursDialog, ChooseDialog, PasswordDialog } from './UserDialogs'
import { WatchedLine } from './WatchedLine'
import { personActivity } from '../devices/useActivityParams'
import styles from './Users.module.css'
import { bitsToMbit, dayName, hourText, mbitToBits, sameUser, type UserDraftValue } from './usersModel'

const UNRATED: readonly UnratedItem[] = ['Book', 'ChannelContent', 'LiveTvChannel', 'Movie', 'Music', 'Trailer', 'Series']
const SYNCPLAY: readonly SyncPlayUserAccessType[] = ['CreateAndJoinGroups', 'JoinGroups', 'None']

/** The short name each changed policy field shows in the Save bar. */
const CHANGE_KEYS: Partial<Record<keyof UserPolicy | 'name', string>> = {
  name: 'web_admin_user_change_name',
  IsAdministrator: 'web_admin_user_change_admin',
  IsDisabled: 'web_admin_user_change_disabled',
  IsHidden: 'web_admin_user_change_hidden',
  EnableCollectionManagement: 'web_admin_user_collections',
  EnableSubtitleManagement: 'web_admin_user_subtitles',
  EnableLyricManagement: 'web_admin_user_lyrics',
  EnableLiveTvAccess: 'web_admin_user_livetv',
  EnableLiveTvManagement: 'web_admin_user_livetv_manage',
  EnableContentDownloading: 'web_admin_user_downloads',
  EnableContentDeletion: 'web_admin_user_change_deletion',
  EnableContentDeletionFromFolders: 'web_admin_user_change_deletion',
  EnableAllFolders: 'web_admin_user_change_folders',
  EnabledFolders: 'web_admin_user_change_folders',
  EnableAllChannels: 'web_admin_user_change_channels',
  EnabledChannels: 'web_admin_user_change_channels',
  EnableAllDevices: 'web_admin_user_change_devices',
  EnabledDevices: 'web_admin_user_change_devices',
  EnableMediaPlayback: 'web_admin_user_media_playback',
  EnableAudioPlaybackTranscoding: 'web_admin_user_audio_transcoding',
  EnableVideoPlaybackTranscoding: 'web_admin_user_video_transcoding',
  EnablePlaybackRemuxing: 'web_admin_user_remuxing',
  ForceRemoteSourceTranscoding: 'web_admin_user_force_remote',
  RemoteClientBitrateLimit: 'web_admin_user_change_bitrate',
  SyncPlayAccess: 'web_admin_user_change_syncplay',
  EnableRemoteControlOfOtherUsers: 'web_admin_user_remote_others',
  EnableSharedDeviceControl: 'web_admin_user_remote_shared',
  MaxParentalRating: 'web_admin_user_change_rating',
  BlockUnratedItems: 'web_admin_user_change_unrated',
  AllowedTags: 'web_admin_user_change_allowed_tags',
  BlockedTags: 'web_admin_user_change_blocked_tags',
  AccessSchedules: 'web_admin_user_change_schedule',
  EnableRemoteAccess: 'web_admin_user_remote',
  LoginAttemptsBeforeLockout: 'web_admin_user_change_lockout',
  MaxActiveSessions: 'web_admin_user_change_sessions',
  AuthenticationProviderId: 'web_admin_user_change_auth',
  PasswordResetProviderId: 'web_admin_user_change_reset',
}

export default function UserPage() {
  const { t, i18n } = useTranslation()
  const lockoutWorks = useLockoutEnforced()
  const params = useParams()
  const userId = normaliseId(params.userId) ?? ''
  const api = useApi()
  const me = useSession()?.user.id
  const qc = useQueryClient()
  const navigate = useNavigate()
  const user = useUser(userId)
  const devices = useUserDevices(userId)
  const recent = useRecentlyWatched(userId)
  const source = useStatsSource()
  const libraries = useStatsLibraries()
  const events = useStatsEvents(30)
  const ratings = useParentalRatings()
  const providers = useAuthProviders()
  const channels = useChannels()
  const upload = useUploadUserPicture(userId)
  const removePicture = useRemoveUserPicture(userId)
  const setAdmin = useSetAdministrator(userId)
  const del = useDeleteUser()
  const now = useNow()
  const [saving, setSaving] = useState(false)
  // why the last save failed (the Save bar's "failed" state, K-Tables); cleared by the next try
  const [saveError, setSaveError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<null | 'picture' | 'removePicture' | 'admin' | 'password' | 'removePassword' | 'channels' | 'devices' | 'schedule' | 'delete'>(null)

  const serverValue = useMemo((): UserDraftValue | undefined => {
    const u = user.data
    if (!u?.Policy) return undefined
    return { name: u.Name ?? '', policy: u.Policy }
  }, [user.data])
  const draft = useDraft<UserDraftValue>(serverValue)
  const self = sameUser(me, userId)
  const name = user.data?.Name ?? ''

  const userStats = useMemo(() => {
    const e = events.data
    if (!e) return null
    const from = now - 30 * 86_400_000
    const mine = e.plays.filter((p) => p.at >= from && normaliseId(p.userId) === userId)
    return { plays: mine.length, seconds: e.source === 'plugin' ? mine.reduce((a, p) => a + (p.seconds ?? 0), 0) : null }
  }, [events.data, userId, now])

  if (user.isError && !user.data) {
    const status = (user.error as { response?: { status?: number } } | null)?.response?.status
    return (
      <DashPage name="user">
        <PageBar title={t('web_admin_users_title')} parent={{ label: t('web_admin_users_title'), to: nav.admin.users() }} />
        {isForbiddenError(user.error) ? (
          <AdminForbidden />
        ) : status === 404 || status === 400 ? (
          <PanelNote>{t('web_admin_user_not_found')}</PanelNote>
        ) : (
          <BlockError onRetry={() => void user.refetch()} />
        )}
      </DashPage>
    )
  }
  if (!user.data || !serverValue) {
    return (
      <DashPage name="user">
        <PageBar title="…" parent={{ label: t('web_admin_users_title'), to: nav.admin.users() }} />
        <BlockLoading />
      </DashPage>
    )
  }

  const v = draft.value
  const pol = v.policy
  const changedKeys = new Set(draft.changes.map((c) => String(c.path[0] === 'policy' ? c.path[1] : c.path[0])))
  const changed = (k: keyof UserPolicy | 'name') => changedKeys.has(k)
  const setP = <K extends keyof UserPolicy>(k: K, value: UserPolicy[K]) => draft.set(['policy', k], value)
  const sw = (k: keyof UserPolicy, labelKey: string, opts: { indent?: boolean; disabled?: boolean; help?: string } = {}) => (
    <SwitchRow
      key={k}
      field={k}
      label={t(labelKey)}
      checked={pol[k] === true}
      onChange={(on) => setP(k, on as never)}
      changed={changed(k)}
      indent={opts.indent}
      disabled={opts.disabled}
      help={opts.help}
    />
  )

  const libs = libraries.data ?? []
  const enabledFolders = (pol.EnabledFolders ?? []).map((f) => normaliseId(f) ?? f)
  const folderCount = pol.EnableAllFolders ? libs.length : enabledFolders.filter((f) => libs.some((l) => l.id === f)).length
  const lastSeen = user.data.LastActivityDate
  const sub = [
    lastSeen ? t('web_admin_user_last_seen', { p1: relativeTime(lastSeen, now, i18n.language) }) : null,
    devices.data ? t('web_admin_user_devices', { count: devices.data.length }) : null,
    t(user.data.HasPassword ? 'web_admin_user_with_password' : 'web_admin_user_without_password'),
  ]
    .filter(Boolean)
    .join(' · ')

  const deletionValue = pol.EnableContentDeletion ? 'all' : (pol.EnableContentDeletionFromFolders?.length ?? 0) > 0 ? 'some' : 'none'
  const ratingOptions = (() => {
    const byValue = new Map<number, string[]>()
    for (const r of ratings.data ?? []) {
      if (r.Value == null || !r.Name) continue
      byValue.set(r.Value, [...(byValue.get(r.Value) ?? []), r.Name])
    }
    const opts = [...byValue.entries()].sort((a, b) => a[0] - b[0]).map(([value, names]) => ({ value: String(value), label: names.slice(0, 3).join(' / ') }))
    if (pol.MaxParentalRating != null && !byValue.has(pol.MaxParentalRating)) opts.push({ value: String(pol.MaxParentalRating), label: String(pol.MaxParentalRating) })
    return [{ value: '', label: t('web_admin_user_no_limit') }, ...opts]
  })()
  const schedules = pol.AccessSchedules ?? []
  const scheduleText =
    schedules.length === 0
      ? t('web_admin_user_schedule_any')
      : `${dayName(t, schedules[0]!.DayOfWeek)} ${hourText(schedules[0]!.StartHour ?? 0)}–${hourText(schedules[0]!.EndHour ?? 24)}${schedules.length > 1 ? ` +${schedules.length - 1}` : ''}`
  const channelText = pol.EnableAllChannels ? t('web_admin_user_channels_all') : (pol.EnabledChannels?.length ?? 0) > 0 ? t('web_admin_user_channels_some', { count: pol.EnabledChannels?.length ?? 0 }) : t('web_admin_user_channels_none')

  const save = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      const policyChanges = draft.changes.filter((c) => c.path[0] === 'policy').map((c) => ({ path: c.path.slice(1), value: c.value }))
      const newName = draft.changes.some((c) => c.path[0] === 'name') ? v.name.trim() : null
      await saveUser(api, user.data!.Id ?? userId, policyChanges, newName || null)
      await Promise.all([qc.invalidateQueries({ queryKey: usersKeys.one(userId) }), qc.invalidateQueries({ queryKey: usersKeys.list() })])
      draft.reset()
      notice(t('web_admin_user_saved'))
    } catch (e) {
      setSaveError(describeAdminError(e))
    } finally {
      setSaving(false)
    }
  }

  const tileValue = (n: number | null | undefined) => (n == null ? '–' : shortNumber(n, i18n.language))
  const names = [...changedKeys].map((k) => (CHANGE_KEYS[k as keyof UserPolicy] ? t(CHANGE_KEYS[k as keyof UserPolicy]!) : k)).map((s) => s.charAt(0).toLocaleLowerCase() + s.slice(1))

  return (
    <DashPage name="user">
      <PageBar
        title={name}
        parent={{ label: t('web_admin_users_title'), to: nav.admin.users() }}
        sub={sub}
        end={
          <>
            {user.data.PrimaryImageTag && (
              <AdminButton kind="textDanger" onClick={() => setDialog('removePicture')} disabled={removePicture.isPending} data-admin-action="remove-picture">
                {t('web_admin_user_remove_picture')}
              </AdminButton>
            )}
            <AdminButton kind="text" onClick={() => setDialog('picture')} disabled={upload.isPending} data-admin-action="upload-picture">
              {t('web_admin_user_upload')}
            </AdminButton>
          </>
        }
      />

      <StatTiles label={t('web_admin_user_tiles')}>
        <StatTile name="plays" icon={<TileIcon>{ICONS.play}</TileIcon>} value={tileValue(userStats?.plays)} caption={t('web_admin_user_tile_plays')} />
        <StatTile
          name="watched"
         
          icon={<TileIcon>{ICONS.clock}</TileIcon>}
          value={userStats?.seconds == null ? '–' : t('web_admin_user_hours', { p1: shortNumber(Math.round(userStats.seconds / 3600), i18n.language) })}
          caption={userStats && userStats.seconds == null ? t('web_admin_user_tile_watched_core') : t('web_admin_user_tile_watched')}
        />
        <StatTile name="devices" icon={<TileIcon>{ICONS.devices}</TileIcon>} value={tileValue(devices.data?.length)} caption={t('web_admin_user_tile_devices')} />
        <StatTile
          name="libraries"
         
          icon={<TileIcon>{ICONS.library}</TileIcon>}
          value={pol.EnableAllFolders ? t('web_admin_user_all') : libraries.data ? t('web_admin_user_of', { p1: folderCount, p2: libs.length }) : '–'}
          caption={t('web_admin_user_tile_libraries')}
        />
      </StatTiles>

      <PanelColumns
        start={
          <>
            <Panel name="profile" title={t('web_admin_user_profile')}>
              <div>
                <FormRow label={t('web_admin_user_name')} changed={changed('name')} field="name">
                  <TextInput value={v.name} onChange={(x) => draft.set(['name'], x)} label={t('web_admin_user_name')} width={220} invalid={v.name.trim() === ''} maxLength={64} name="name" />
                </FormRow>
                {sw('IsDisabled', 'web_admin_user_disable', { disabled: self && !pol.IsDisabled, help: self ? t('web_admin_user_self_body') : undefined })}
                {sw('IsHidden', 'web_admin_user_hide')}
              </div>
            </Panel>
            <Panel name="playback" title={t('web_admin_user_playback')}>
              <div>
                {sw('EnableMediaPlayback', 'web_admin_user_media_playback')}
                {sw('EnableAudioPlaybackTranscoding', 'web_admin_user_audio_transcoding', { indent: true })}
                {sw('EnableVideoPlaybackTranscoding', 'web_admin_user_video_transcoding', { indent: true })}
                {sw('EnablePlaybackRemuxing', 'web_admin_user_remuxing', { indent: true })}
                {sw('ForceRemoteSourceTranscoding', 'web_admin_user_force_remote')}
                <FormRow label={t('web_admin_user_bitrate')} changed={changed('RemoteClientBitrateLimit')} field="RemoteClientBitrateLimit">
                  <NumberField
                    value={bitsToMbit(pol.RemoteClientBitrateLimit)}
                    onChange={(n) => setP('RemoteClientBitrateLimit', mbitToBits(n))}
                    label={t('web_admin_user_bitrate')}
                    min={0}
                    max={1000}
                    unit={t('web_admin_user_mbit')}
                    placeholder={t('web_admin_user_bitrate_none')}
                  />
                </FormRow>
                <FormRow label={t('web_admin_user_syncplay')} changed={changed('SyncPlayAccess')} field="SyncPlayAccess">
                  <Select
                    value={pol.SyncPlayAccess ?? 'CreateAndJoinGroups'}
                    onChange={(x) => setP('SyncPlayAccess', x as SyncPlayUserAccessType)}
                    options={SYNCPLAY.map((s) => ({ value: s, label: t(`web_admin_user_syncplay_${s}`) }))}
                    label={t('web_admin_user_syncplay')}
                    width={260}
                  />
                </FormRow>
                {sw('EnableRemoteControlOfOtherUsers', 'web_admin_user_remote_others')}
                {sw('EnableSharedDeviceControl', 'web_admin_user_remote_shared')}
              </div>
            </Panel>
            <Panel name="limits" title={t('web_admin_user_limits')}>
              <div>
                <FormRow label={t('web_admin_user_max_rating')} changed={changed('MaxParentalRating')} field="MaxParentalRating">
                  <Select
                    value={pol.MaxParentalRating == null ? '' : String(pol.MaxParentalRating)}
                    onChange={(x) => setP('MaxParentalRating', x === '' ? null : Number(x))}
                    options={ratingOptions}
                    label={t('web_admin_user_max_rating')}
                    width={260}
                  />
                </FormRow>
                <FormRow label={t('web_admin_user_block_unrated')} changed={changed('BlockUnratedItems')} field="BlockUnratedItems" />
                <CheckList
                  items={UNRATED.map((u) => ({ value: u, label: t(`web_admin_user_unrated_${u}`) }))}
                  value={pol.BlockUnratedItems ?? []}
                  onChange={(x) => setP('BlockUnratedItems', x as UnratedItem[])}
                  label={t('web_admin_user_block_unrated')}
                  className={styles.checks}
                />
                <FormRow label={t('web_admin_user_allowed_tags')} changed={changed('AllowedTags')} field="AllowedTags">
                  <TagRow value={pol.AllowedTags ?? []} onChange={(x) => setP('AllowedTags', x)} label={t('web_admin_user_allowed_tags')} noneLabel={t('web_admin_user_tags_none')} addLabel={t('web_admin_user_add_tag')} removeLabel={(tag) => t('web_admin_user_remove_tag', { p1: tag })} />
                </FormRow>
                <FormRow label={t('web_admin_user_blocked_tags')} changed={changed('BlockedTags')} field="BlockedTags">
                  <TagRow value={pol.BlockedTags ?? []} onChange={(x) => setP('BlockedTags', x)} label={t('web_admin_user_blocked_tags')} noneLabel={t('web_admin_user_tags_none')} addLabel={t('web_admin_user_add_tag')} removeLabel={(tag) => t('web_admin_user_remove_tag', { p1: tag })} />
                </FormRow>
                <FormRow label={t('web_admin_user_schedule')} changed={changed('AccessSchedules')} field="AccessSchedules">
                  {schedules.length === 0 ? (
                    <RowValue>{scheduleText}</RowValue>
                  ) : (
                    <span className={styles.chips}>
                      {schedules.map((sc, i) => {
                        const text = `${dayName(t, sc.DayOfWeek, i18n.language)} ${hourText(sc.StartHour ?? 0)}–${hourText(sc.EndHour ?? 24)}`
                        return (
                          <RemovableChip
                            key={`${sc.DayOfWeek}-${sc.StartHour}-${sc.EndHour}-${i}`}
                            label={text}
                            removeLabel={t('web_admin_user_schedule_remove_one', { p1: text })}
                            onRemove={() => setP('AccessSchedules', schedules.filter((_, j) => j !== i))}
                            marker="schedule"
                          />
                        )
                      })}
                    </span>
                  )}
                  <RowAction onClick={() => setDialog('schedule')} name="schedule">
                    {t('web_admin_user_add_hours')}
                  </RowAction>
                </FormRow>
              </div>
            </Panel>
          </>
        }
        end={
          <>
            <PersonSettingsPanel userId={userId} />
            <Panel
              name="recent"
              title={t('web_admin_users_recent')}
              sub={source ? t(source === 'plugin' ? 'web_admin_users_recent_plugin' : 'web_admin_users_recent_core') : undefined}
              end={
                <Link to={personActivity(userId)} className={styles.headLink} data-focusable data-admin-person-activity>
                  {t('web_admin_users_all_plays')}
                </Link>
              }
            >
              {recent.isError && !recent.data ? (
                <BlockError onRetry={() => void recent.refetch()} />
              ) : !recent.data ? (
                <BlockLoading />
              ) : recent.data.length === 0 ? (
                <BlockEmpty text={t('web_admin_users_recent_none')} />
              ) : (
                <ul className={styles.recent} data-admin-recent>
                  {recent.data.map((w, i) => (
                    <li key={`${w.itemId ?? 'gone'}-${w.at}-${i}`} className={styles.recentRow} data-admin-row>
                      <WatchedLine watched={w} now={now} lang={i18n.language} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel name="permissions" title={t('web_admin_user_permissions')}>
              <div>
                <FormRow label={t('web_admin_user_admin')} changed={changed('IsAdministrator')} field="IsAdministrator" help={self && pol.IsAdministrator ? t('web_admin_user_self_body') : undefined}>
                  <RowValue>{t(pol.IsAdministrator ? 'web_admin_user_yes' : 'web_admin_user_no')}</RowValue>
                  {/* your own rights: faded with the reason under the row, as every self-protection (audit F16) */}
                  <RowAction onClick={() => setDialog('admin')} disabled={self && pol.IsAdministrator} name="admin">
                    {t(pol.IsAdministrator ? 'web_admin_user_remove_admin' : 'web_admin_user_make_admin')}
                  </RowAction>
                </FormRow>
                {sw('EnableCollectionManagement', 'web_admin_user_collections')}
                {sw('EnableSubtitleManagement', 'web_admin_user_subtitles')}
                {sw('EnableLyricManagement', 'web_admin_user_lyrics')}
                {sw('EnableLiveTvAccess', 'web_admin_user_livetv')}
                {sw('EnableLiveTvManagement', 'web_admin_user_livetv_manage')}
                {sw('EnableContentDownloading', 'web_admin_user_downloads')}
                <FormRow label={t('web_admin_user_deletion')} changed={changed('EnableContentDeletion') || changed('EnableContentDeletionFromFolders')} field="EnableContentDeletion">
                  <Select
                    value={deletionValue}
                    onChange={(x) => {
                      setP('EnableContentDeletion', x === 'all')
                      if (x !== 'some') setP('EnableContentDeletionFromFolders', [])
                    }}
                    options={[
                      { value: 'none', label: t('web_admin_user_deletion_none') },
                      { value: 'all', label: t('web_admin_user_deletion_all') },
                      ...(deletionValue === 'some' ? [{ value: 'some', label: t('web_admin_user_deletion_some', { count: pol.EnableContentDeletionFromFolders?.length ?? 0 }) }] : []),
                    ]}
                    label={t('web_admin_user_deletion')}
                    width={260}
                  />
                </FormRow>
              </div>
            </Panel>
            <Panel name="library-access" title={t('web_admin_user_library_access')}>
              <div>
                {sw('EnableAllFolders', 'web_admin_user_all_libraries')}
                {!pol.EnableAllFolders && (
                  <CheckList
                    items={libs.map((l) => ({ value: l.id, label: l.name }))}
                    value={enabledFolders}
                    onChange={(x) => setP('EnabledFolders', x)}
                    label={t('web_admin_user_libraries')}
                    className={styles.checks}
                  />
                )}
                <FormRow label={t('web_admin_user_channels')} changed={changed('EnableAllChannels') || changed('EnabledChannels')} field="channels">
                  <RowValue>{channelText}</RowValue>
                  <RowAction onClick={() => setDialog('channels')} name="channels">
                    {t('web_admin_user_choose')}
                  </RowAction>
                </FormRow>
                {sw('EnableAllDevices', 'web_admin_user_all_devices')}
                {!pol.EnableAllDevices && (
                  <FormRow label={t('web_admin_user_devices_some', { count: pol.EnabledDevices?.length ?? 0 })} indent changed={changed('EnabledDevices')} field="EnabledDevices">
                    <RowAction onClick={() => setDialog('devices')} name="devices">
                      {t('web_admin_user_choose')}
                    </RowAction>
                  </FormRow>
                )}
              </div>
            </Panel>
            <Panel name="sign-in" title={t('web_admin_user_signin')}>
              <div>
                <FormRow label={t('web_admin_user_password')} field="password">
                  <RowValue>{t(user.data.HasPassword ? 'web_admin_user_password_set' : 'web_admin_user_password_none')}</RowValue>
                  <RowAction onClick={() => setDialog('password')} name="set-password">
                    {t('web_admin_user_set_new')}
                  </RowAction>
                  {user.data.HasPassword && (
                    <RowAction onClick={() => setDialog('removePassword')} danger name="remove-password">
                      {t('web_admin_user_remove')}
                    </RowAction>
                  )}
                </FormRow>
                {sw('EnableRemoteAccess', 'web_admin_user_remote')}
                <FormRow label={t('web_admin_user_lockout')} help={lockoutWorks === false ? `${t('web_admin_user_lockout_help')} ${t('web_admin_user_lockout_not_enforced')}` : t('web_admin_user_lockout_help')} changed={changed('LoginAttemptsBeforeLockout')} field="LoginAttemptsBeforeLockout">
                  {/* empty = never (-1); 0 is not offered: Jellyfin turns it into 3 (UserManager.cs:815-830) */}
                  <NumberField
                    value={(pol.LoginAttemptsBeforeLockout ?? -1) > 0 ? (pol.LoginAttemptsBeforeLockout ?? null) : null}
                    onChange={(n) => setP('LoginAttemptsBeforeLockout', n ?? -1)}
                    label={t('web_admin_user_lockout')}
                    min={1}
                    max={1000}
                    integer
                    width={160}
                    placeholder={t('web_admin_user_lockout_never')}
                  />
                </FormRow>
                <FormRow label={t('web_admin_user_sessions')} help={t('web_admin_user_sessions_help')} changed={changed('MaxActiveSessions')} field="MaxActiveSessions">
                  <NumberField value={pol.MaxActiveSessions ?? 0} onChange={(n) => setP('MaxActiveSessions', n ?? 0)} label={t('web_admin_user_sessions')} min={0} max={1000} integer width={160} />
                </FormRow>
                <FormRow label={t('web_admin_user_auth_provider')} changed={changed('AuthenticationProviderId')} field="AuthenticationProviderId">
                  <Select
                    value={pol.AuthenticationProviderId}
                    onChange={(x) => setP('AuthenticationProviderId', x)}
                    options={providerOptions(providers.data?.auth, pol.AuthenticationProviderId)}
                    label={t('web_admin_user_auth_provider')}
                    width={260}
                  />
                </FormRow>
                <FormRow label={t('web_admin_user_reset_provider')} changed={changed('PasswordResetProviderId')} field="PasswordResetProviderId">
                  <Select
                    value={pol.PasswordResetProviderId}
                    onChange={(x) => setP('PasswordResetProviderId', x)}
                    options={providerOptions(providers.data?.reset, pol.PasswordResetProviderId)}
                    label={t('web_admin_user_reset_provider')}
                    width={260}
                  />
                </FormRow>
              </div>
            </Panel>
          </>
        }
      />

      <DangerStrip
        name="delete-user"
        title={t('web_admin_user_delete_title', { p1: name })}
        body={t('web_admin_user_delete_confirm_body')}
        action={t('web_admin_user_delete_action', { p1: name })}
        onAction={() => setDialog('delete')}
        disabled={self}
        disabledReason={t('web_admin_user_self_body')}
      />

      <SaveBar busy={saving} error={saveError} dirty={draft.dirty} changeCount={changedKeys.size} names={names} saving={saving || v.name.trim() === ''} onSave={() => void save()} onDiscard={draft.reset} blocker={draft.blocker} />

      <AdminConfirm
        open={dialog === 'removePicture'}
        tone="danger"
        title={t('web_admin_user_remove_picture_title', { p1: name })}
        body={t('web_admin_user_remove_picture_body')}
        cancelLabel={t('web_admin_users_cancel')}
        confirmLabel={t('web_admin_user_remove_picture')}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null)
          removePicture.mutate(undefined, { onSuccess: () => notice(t('web_admin_user_picture_removed')) })
        }}
      />
      <AdminConfirm
        open={dialog === 'admin'}
        tone={pol.IsAdministrator ? 'danger' : 'default'}
        title={t(pol.IsAdministrator ? 'web_admin_user_remove_admin_title' : 'web_admin_user_make_admin_title', { p1: name })}
        body={t(pol.IsAdministrator ? 'web_admin_user_remove_admin_body' : 'web_admin_user_make_admin_body', { p1: name })}
        cancelLabel={t('web_admin_users_cancel')}
        confirmLabel={t(pol.IsAdministrator ? 'web_admin_user_remove_admin' : 'web_admin_user_make_admin')}
        onCancel={() => setDialog(null)}
        busy={setAdmin.isPending}
        onConfirm={() => {
          const next = !pol.IsAdministrator
          setAdmin.mutate(next, {
            onSuccess: () => {
              setDialog(null)
              notice(t(next ? 'web_admin_user_admin_made' : 'web_admin_user_admin_removed', { p1: name }))
            },
          })
        }}
      />
      <AdminConfirm
        open={dialog === 'delete'}
        tone="danger"
        title={t('web_admin_user_delete_confirm_title', { p1: name })}
        body={t('web_admin_user_delete_confirm_body')}
        cancelLabel={t('web_admin_users_cancel')}
        confirmLabel={t('web_admin_user_delete_confirm')}
        typedConfirm={{ phrase: name, label: t('web_admin_user_delete_type', { p1: name }) }}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null)
          del.mutate(user.data!.Id ?? userId, {
            onSuccess: () => {
              draft.reset()
              notice(t('web_admin_user_deleted', { p1: name }))
              navigate(nav.admin.users(), { replace: true })
            },
          })
        }}
      />
      <PasswordDialog open={dialog === 'password'} userId={user.data.Id ?? userId} name={name} onClose={() => setDialog(null)} />
      <PasswordDialog open={dialog === 'removePassword'} userId={user.data.Id ?? userId} name={name} remove onClose={() => setDialog(null)} />
      <ChooseDialog
        open={dialog === 'channels'}
        title={t('web_admin_user_choose_channels', { p1: name })}
        allLabel={t('web_admin_user_channels_all')}
        searchLabel={t('web_admin_user_search_channels')}
        all={pol.EnableAllChannels === true}
        items={(channels.data ?? []).map((c) => ({ value: normaliseId(c.Id) ?? '', label: c.Name ?? '' }))}
        chosen={(pol.EnabledChannels ?? []).map((c) => normaliseId(c) ?? c)}
        empty={t('web_admin_user_no_channels')}
        onClose={() => setDialog(null)}
        onDone={(all, chosen) => {
          setP('EnableAllChannels', all)
          setP('EnabledChannels', all ? [] : chosen)
          setDialog(null)
        }}
      />
      <ChooseDialog
        open={dialog === 'devices'}
        title={t('web_admin_user_choose_devices', { p1: name })}
        all={false}
        items={(devices.data ?? []).map((d) => ({ value: d.Id ?? '', label: d.Name ?? '', detail: d.AppName ?? undefined }))}
        chosen={pol.EnabledDevices ?? []}
        intro={t('web_admin_user_devices_intro', { p1: name })}
        empty={t('web_admin_user_no_devices', { p1: name })}
        onClose={() => setDialog(null)}
        onDone={(_, chosen) => {
          setP('EnabledDevices', chosen)
          setDialog(null)
        }}
      />
      <PictureDialog
        open={dialog === 'picture'}
        name={name}
        busy={upload.isPending}
        onClose={() => setDialog(null)}
        onSave={(picture) =>
          upload.mutate(picture, {
            onSuccess: () => {
              setDialog(null)
              notice(t('web_admin_user_picture_uploaded'))
            },
          })
        }
      />
      <AddHoursDialog
        open={dialog === 'schedule'}
        name={name}
        onClose={() => setDialog(null)}
        onAdd={(entry: AccessSchedule) => {
          setP('AccessSchedules', [...schedules, entry])
          setDialog(null)
        }}
      />
    </DashPage>
  )
}

/** A provider select's options; the current id stays listed even when the server no longer offers it. */
function providerOptions(list: readonly { Name?: string | null; Id?: string | null }[] | undefined, current: string) {
  const opts = (list ?? []).filter((p) => p.Id).map((p) => ({ value: p.Id!, label: p.Name ?? p.Id! }))
  if (current && !opts.some((o) => o.value === current)) opts.push({ value: current, label: current.split('.').pop() ?? current })
  return opts
}

const ICONS = {
  play: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8.5l5 3.5-5 3.5z" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  devices: (
    <>
      <rect x="2" y="5" width="14" height="10" rx="1" />
      <path d="M6 19h6M9 15v4M18 9h3a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z" />
    </>
  ),
  library: (
    <>
      <rect x="4" y="4" width="14" height="16" rx="1" />
      <path d="M20 7v13a1 1 0 0 1-1 1H7M9.5 9l4 3-4 3z" />
    </>
  ),
}
