// Admin › Users › one person › Settings (boards ST-Person, ST-Person-States, ST-Phone-Person): every app setting with its value, where it comes from and a way back to their own; their Jellyfin settings; changes wait in one save bar; presets with Now → After; everything back to the defaults.
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useBlocker, useParams, useSearchParams } from 'react-router'
import type { Layers } from '../../../api/settingsCatalog/layers'
import { HEBREW_VIEWERS } from '../../../api/settingsCatalog/presets'
import type { JellyfinFields, Preset } from '../../../api/settingsCatalog/types'
import { nav } from '../../../app/nav'
import { describeAdminError } from '../api/useAdminMutation'
import { useUser, useUserDevices } from '../api/users'
import { BlockError, BlockLoading } from '../overview/BlockStates'
import { AdminButton } from '../ui/AdminButton'
import { AdminConfirm } from '../ui/AdminConfirm'
import { adminWhen } from '../ui/adminWhen'
import { Avatar } from '../ui/Avatar'
import { ChipGroup } from '../ui/ChipGroup'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelGrid } from '../ui/Panel'
import { SaveBar } from '../ui/SaveBar'
import { ApplyPresetDialog } from './ApplyPresetDialog'
import { JellyfinSettingsPanel } from './JellyfinSettingsPanel'
import { PersonSettingRow } from './PersonSettingRow'
import { PersonSettingRows } from './PersonSettingRows'
import { PrefValueEditor } from './PrefValueEditor'
import { ApplyError, syncAvailable, useCatalog, usePersonDocs, useResetPerson, useSavePerson } from './settingsQueries'
import { SyncOffNotice } from './SyncOffNotice'
import { isolate, personLayers, personValue, personValueWithoutYours, portableGroups, presetName, type DraftEntry, type PersonDocs, type SettingDesc } from './settingsModel'
import styles from './SettingsDefaults.module.css'
import { SourceChip, type ChipKind } from './SourceChip'
import { JELLYFIN_LABEL_KEYS } from './useJellyfinText'

/** Choices moved in from a browser's old storage carry an early time; they show without a date. */
const DATED_FROM = 1e12
type Filter = 'all' | 'changed' | 'yours'

export default function PersonSettingsPage() {
  const { t } = useTranslation()
  const userId = useParams().userId ?? ''
  const [search, setSearch] = useSearchParams()
  const user = useUser(userId)
  // settings that follow the person off on this server: only their Jellyfin settings here, and their documents are not
  // read (Jellyfin would create empty ones)
  const sync = syncAvailable()
  const docs = usePersonDocs(userId, sync)
  const catalog = useCatalog()
  const save = useSavePerson(userId)
  const [draft, setDraft] = useState<Record<string, DraftEntry>>({})
  const [jfDraft, setJfDraft] = useState<JellyfinFields>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  // leaving the page (not just opening a preset's dialog) with waiting changes asks first, as the other admin drafts do
  const dirty = Object.keys(draft).length + Object.keys(jfDraft).length > 0
  const dirtyRef = useRef(dirty)
  useEffect(() => {
    dirtyRef.current = dirty
  }, [dirty])
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirtyRef.current && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (!dirty) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [dirty])
  const rawName = user.data?.Name ?? ''
  // the person's name inside sentences (the page title and the avatar use the plain name)
  const name = rawName ? isolate(rawName) : ''
  const config = user.data?.Configuration
  const presets: Preset[] = catalog.data?.presets ?? [HEBREW_VIEWERS]
  const applying = presets.find((p) => p.id === search.get('apply')) ?? null
  const closeApply = () =>
    setSearch(
      (s) => {
        s.delete('apply')
        return s
      },
      { replace: true },
    )

  const bar = (
    <PageBar
      title={t('web_admin_settings_person_title_plain')}
      parent={{ label: rawName || t('web_admin_users_title'), to: rawName ? nav.admin.user(userId) : nav.admin.users() }}
      end={
        <>
          {sync &&
            presets.map((p) => (
            <AdminButton key={p.id} kind="text" onClick={() => setSearch({ apply: p.id }, { replace: true })}>
              {t('web_admin_settings_apply_named', { p1: isolate(presetName(p, t)) })}
            </AdminButton>
            ))}
          <AdminButton kind="text" to={nav.admin.user(userId)}>
            {t('web_admin_settings_profile')}
          </AdminButton>
        </>
      }
    />
  )
  if (user.isError || docs.isError) {
    return (
      <DashPage name="person-settings">
        {bar}
        <BlockError onRetry={() => void Promise.all([user.refetch(), docs.refetch()])} />
      </DashPage>
    )
  }
  const layers = docs.data ? personLayers(docs.data, catalog.data?.defaults ?? {}) : null
  const groups = portableGroups()
  const appNames = groups.flatMap((g) => g.settings).filter((s) => s.key in draft).map((s) => t(s.titleKey))
  const jfNames = (Object.keys(jfDraft) as (keyof JellyfinFields)[]).map((f) => t(JELLYFIN_LABEL_KEYS[f]))
  const changeCount = appNames.length + jfNames.length

  const onSave = () => {
    setSaveError(null)
    save.mutate(
      { app: draft, jellyfin: jfDraft },
      {
        onSuccess: () => {
          setDraft({})
          setJfDraft({})
          notice(t('web_admin_settings_saved_for', { p1: name }), { kind: 'ok' })
        },
        onError: (e) => {
          const step = e instanceof ApplyError ? e.step : 'app'
          if (step === 'app') setJfDraft({}) // Jellyfin's part was saved before the app part failed
          setSaveError(t(step === 'jellyfin' ? 'web_admin_settings_save_failed_jf' : 'web_admin_settings_save_failed_app', { p1: describeAdminError(e instanceof ApplyError ? e.cause : e) }))
        },
      },
    )
  }

  return (
    <DashPage name="person-settings">
      {bar}
      {!user.data || (sync && (!docs.data || !layers)) ? (
        <BlockLoading rows={8} />
      ) : (
        <>
          <PersonLine userId={userId} name={rawName} lastSeen={user.data.LastActivityDate ?? null} />
          {sync && layers ? <FilterAndLegend layers={layers} filter={filter} setFilter={setFilter} name={name} /> : <SyncOffNotice />}
          <PanelGrid>
            {sync && layers && docs.data && groups.map((g) => {
              const rows = g.settings.filter((s) => shown(s, layers, filter))
              if (!rows.length) return null
              return (
                <Panel key={g.titleKey} name={`person-group-${g.titleKey}`} span={12} title={t(g.titleKey)}>
                  <PersonSettingRows>
                    {rows.map((s) => (
                      <AppRow key={s.key} desc={s} layers={layers} docs={docs.data!} name={name} entry={draft[s.key]} onDraft={(e) => setDraft((d) => withEntry(d, s.key, e))} />
                    ))}
                  </PersonSettingRows>
                </Panel>
              )
            })}
            <JellyfinSettingsPanel
              name={name}
              config={config}
              draft={jfDraft}
              onChange={(f, v) =>
                setJfDraft((d) => {
                  const next = { ...d, [f]: v }
                  if ((config?.[f] ?? '') === (v ?? '')) delete next[f]
                  return next
                })
              }
              onUndo={(f) =>
                setJfDraft((d) => {
                  const next = { ...d }
                  delete next[f]
                  return next
                })
              }
            />
            {sync && (
              <Panel name="person-reset" span={12} title={t('web_admin_settings_reset_title')}>
                <ResetPerson userId={userId} name={name} />
              </Panel>
            )}
          </PanelGrid>
          <SaveBar
            dirty={changeCount > 0}
            changeCount={changeCount}
            names={[...appNames, ...jfNames]}
            busy={save.isPending}
            saving={save.isPending}
            error={saveError}
            saveLabel={t('web_admin_settings_save_for', { p1: name })}
            blocker={blocker}
            onSave={onSave}
            onDiscard={() => {
              setDraft({})
              setJfDraft({})
              setSaveError(null)
            }}
          />
        </>
      )}
      {applying && layers && <ApplyPresetDialog userId={userId} personName={name} preset={applying} layers={layers} config={config} onClose={closeApply} />}
    </DashPage>
  )
}

function withEntry(d: Record<string, DraftEntry>, key: string, e: DraftEntry | null): Record<string, DraftEntry> {
  const next = { ...d }
  if (e) next[key] = e
  else delete next[key]
  return next
}

function shown(s: SettingDesc, layers: Layers, filter: Filter): boolean {
  if (filter === 'all') return true
  const src = personValue(s.key, layers).source
  return filter === 'yours' ? src === 'admin' : src !== 'builtin'
}

function PersonLine({ userId, name, lastSeen }: { userId: string; name: string; lastSeen: string | null }) {
  const { t, i18n } = useTranslation()
  const devices = useUserDevices(userId)
  const [now] = useState(() => Date.now())
  const parts = [
    devices.data ? t('web_admin_settings_person_devices', { count: devices.data.length }) : null,
    lastSeen ? t('web_admin_settings_person_seen', { p1: adminWhen(Date.parse(lastSeen), now, i18n.language) }) : null,
  ].filter(Boolean)
  return (
    <div className={styles.personLine}>
      <Avatar name={name} id={userId} size={40} />
      <span className={styles.personText}>
        <span className={styles.personName}>{name}</span>
        {parts.length > 0 && <span className={styles.note}>{parts.join(' · ')}</span>}
      </span>
    </div>
  )
}

function FilterAndLegend({ layers, filter, setFilter, name }: { layers: Layers; filter: Filter; setFilter: (f: Filter) => void; name: string }) {
  const { t } = useTranslation()
  const all = portableGroups().flatMap((g) => g.settings)
  const sources = all.map((s) => personValue(s.key, layers).source)
  return (
    <div className={styles.legendBlock}>
      <ChipGroup<Filter>
        label={t('web_admin_settings_filter')}
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: t('web_admin_settings_filter_all', { p1: all.length }) },
          { value: 'changed', label: t('web_admin_settings_filter_changed', { p1: sources.filter((s) => s !== 'builtin').length }) },
          { value: 'yours', label: t('web_admin_settings_filter_yours', { p1: sources.filter((s) => s === 'admin').length }) },
        ]}
      />
      <p className={styles.infoLine}>
        <LineIcon name="info" />
        {t('web_admin_settings_device_note', { p1: name })}
      </p>
      <div className={styles.legend}>
        <span className={styles.note}>{t('web_admin_settings_legend')}</span>
        <SourceChip kind="builtin" label={t('web_admin_settings_chip_builtin')} />
        <SourceChip kind="default" label={t('web_admin_settings_chip_default')} />
        <SourceChip kind="admin" label={t('web_admin_settings_chip_you')} />
        <SourceChip kind="mine" label={t('web_admin_settings_chip_theirs', { p1: name })} />
      </div>
    </div>
  )
}

/** "today", else a short date in the panel's language. */
function useShortDate() {
  const { t, i18n } = useTranslation()
  return (at: number): string | null => {
    if (at < DATED_FROM) return null
    const d = new Date(at)
    if (d.toDateString() === new Date().toDateString()) return t('web_admin_settings_today')
    return new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric' }).format(d)
  }
}

function AppRow({ desc, layers, docs, name, entry, onDraft }: { desc: SettingDesc; layers: Layers; docs: PersonDocs; name: string; entry: DraftEntry | undefined; onDraft: (e: DraftEntry | null) => void }) {
  const { t } = useTranslation()
  const date = useShortDate()
  const r = personValue(desc.key, layers)
  const back = personValueWithoutYours(desc.key, layers)
  const shownValue = entry?.kind === 'set' ? entry.value : entry?.kind === 'back' ? back.value : r.value

  const chip = (): { kind: ChipKind; label: string; tip: string } => {
    if (entry?.kind === 'set') return { kind: 'pending', label: t('web_admin_settings_chip_will_be_you'), tip: t('web_admin_settings_tip_pending', { p1: name }) }
    if (entry?.kind === 'back') return { kind: 'pending', label: t('web_admin_settings_chip_will_be_back'), tip: t('web_admin_settings_tip_pending', { p1: name }) }
    const when = date(r.at)
    switch (r.source) {
      case 'admin': {
        const preset = r.by?.startsWith('preset:') ? r.by.slice(7) : null
        const label = [t('web_admin_settings_chip_you'), when].filter(Boolean).join(' · ')
        const tip = preset ? t('web_admin_settings_tip_preset', { p1: preset === 'hebrew' ? t('web_admin_settings_preset_hebrew') : preset, p2: name }) : t('web_admin_settings_tip_you', { p1: name })
        return { kind: 'admin', label, tip }
      }
      case 'mine':
        return {
          kind: 'mine',
          label: [t('web_admin_settings_chip_theirs', { p1: name }), when].filter(Boolean).join(' · '),
          tip: when ? t('web_admin_settings_tip_theirs_dated', { p1: name, p2: when }) : t('web_admin_settings_tip_theirs', { p1: name }),
        }
      case 'default':
        return { kind: 'default', label: t('web_admin_settings_chip_default'), tip: t('web_admin_settings_tip_default') }
      default:
        return { kind: 'builtin', label: t('web_admin_settings_chip_builtin'), tip: t('web_admin_settings_tip_builtin') }
    }
  }
  const c = chip()
  const yoursNow = r.source === 'admin' && !!docs.managed.values[desc.key]

  return (
    <PersonSettingRow
      id={desc.key}
      name={t(desc.titleKey)}
      changed={!!entry}
      control={
        <PrefValueEditor
          desc={desc}
          value={shownValue}
          width={240}
          onChange={(v) => {
            // choosing what they already see again is no change
            const same = JSON.stringify(v) === JSON.stringify(r.value)
            onDraft(same && !yoursNow ? null : { kind: 'set', value: v })
          }}
        />
      }
      chip={<SourceChip kind={c.kind} label={c.label} tip={c.tip} />}
      action={
        entry ? (
          <AdminButton kind="text" onClick={() => onDraft(null)}>
            {t('web_admin_settings_undo')}
          </AdminButton>
        ) : yoursNow ? (
          <AdminButton kind="text" onClick={() => onDraft({ kind: 'back' })}>
            {t('web_admin_settings_back_theirs', { p1: name })}
          </AdminButton>
        ) : undefined
      }
    />
  )
}

function ResetPerson({ userId, name }: { userId: string; name: string }) {
  const { t } = useTranslation()
  const reset = useResetPerson(userId)
  const [asking, setAsking] = useState(false)
  return (
    <div className={styles.danger}>
      <p className={styles.note}>{t('web_admin_settings_reset_note')}</p>
      <AdminButton kind="danger" onClick={() => setAsking(true)}>
        {t('web_admin_settings_reset_button')}
      </AdminButton>
      <AdminConfirm
        open={asking}
        tone="danger"
        title={t('web_admin_settings_reset_confirm_title', { p1: name })}
        body={t('web_admin_settings_reset_confirm_body')}
        cancelLabel={t('cancel')}
        confirmLabel={t('web_admin_settings_reset_button')}
        busy={reset.isPending}
        onCancel={() => setAsking(false)}
        onConfirm={() =>
          reset.mutate(undefined, {
            onSuccess: () => {
              setAsking(false)
              notice(t('web_admin_settings_reset_done', { p1: name }), { kind: 'ok' })
            },
          })
        }
      />
    </div>
  )
}
