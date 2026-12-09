// Admin › Users › Default settings (boards ST-Defaults, ST-Phone-Defaults): every setting that follows a person with its default in place; a changed value asks "Who gets …?" (people who never chose, or everyone) before saving; the presets beside the list, applied one person at a time.
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import type { Catalog, DefaultValue, Preset } from '../../../api/settingsCatalog/types'
import { nav } from '../../../app/nav'
import { useUsersList } from '../api/users'
import { BlockError, BlockLoading } from '../overview/BlockStates'
import { AdminButton } from '../ui/AdminButton'
import { AdminDialog } from '../ui/AdminDialog'
import { adminWhen } from '../ui/adminWhen'
import { Avatar } from '../ui/Avatar'
import { EmptyState } from '../ui/EmptyState'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel } from '../ui/Panel'
import { RadioList } from '../ui/RadioList'
import { TextInput } from '../ui/TextInput'
import { PersonSettingRow } from './PersonSettingRow'
import { PersonSettingRows } from './PersonSettingRows'
import { PresetParts } from './PresetParts'
import { PrefValueEditor } from './PrefValueEditor'
import { catalogAvailable, syncAvailable, useCatalog, usePutDefault, useRemoveDefault } from './settingsQueries'
import { SyncOffNotice } from './SyncOffNotice'
import { builtinValue, isolate, portableGroups, presetName, type SettingDesc } from './settingsModel'
import styles from './SettingsDefaults.module.css'
import { SourceChip } from './SourceChip'
import { useValueText } from './useValueText'

export default function DefaultsPage() {
  const { t } = useTranslation()
  const catalog = useCatalog()
  const bar = <PageBar title={t('web_admin_settings_title')} parent={{ label: t('web_admin_users_title'), to: nav.admin.users() }} />

  if (!catalogAvailable()) {
    return (
      <DashPage name="settings-defaults">
        {bar}
        <EmptyState icon="info" title={t('web_admin_settings_off')} hint={t('web_admin_settings_off_hint')} />
      </DashPage>
    )
  }
  if (catalog.isError) {
    return (
      <DashPage name="settings-defaults">
        {bar}
        <BlockError onRetry={() => void catalog.refetch()} />
      </DashPage>
    )
  }
  const c = catalog.data
  return (
    <DashPage name="settings-defaults">
      {bar}
      <div className={styles.defaultsLayout}>
        <div className={styles.defaultsMain}>
          {!syncAvailable() && <SyncOffNotice />}
          <p className={styles.infoLine}>
            <LineIcon name="info" />
            {t('web_admin_settings_defaults_info')}
          </p>
          {!c ? <BlockLoading rows={8} /> : <DefaultGroups catalog={c} />}
        </div>
        <Panel name="settings-presets" title={t('web_admin_settings_presets')} sub={t('web_admin_settings_presets_note')} className={styles.presetsPanel}>
          {!c ? <BlockLoading rows={2} /> : c.presets.map((p) => <PresetCard key={p.id} preset={p} />)}
        </Panel>
      </div>
    </DashPage>
  )
}

function DefaultGroups({ catalog }: { catalog: Catalog }) {
  const { t } = useTranslation()
  const groups = useMemo(() => portableGroups(), [])
  return (
    <>
      {groups.map((g) => (
        <Panel key={g.titleKey} name={`defaults-group-${g.titleKey}`} title={t(g.titleKey)}>
          <PersonSettingRows>
            {g.settings.map((s) => (
              <DefaultRow key={s.key} desc={s} current={catalog.defaults[s.key]} />
            ))}
          </PersonSettingRows>
        </Panel>
      ))}
    </>
  )
}

/** One setting: its default in place; a new value waits under the row with "Who gets …?" until Save default. */
function DefaultRow({ desc, current }: { desc: SettingDesc; current: DefaultValue | undefined }) {
  const { t, i18n } = useTranslation()
  const text = useValueText()
  const users = useUsersList()
  const put = usePutDefault()
  const remove = useRemoveDefault()
  const [pending, setPending] = useState<{ value: unknown } | null>(null)
  const [everyone, setEveryone] = useState(false)
  const [now] = useState(() => Date.now())
  const builtin = builtinValue(desc.key)
  const value = current ? current.v : builtin
  const title = t(desc.titleKey)

  const by = current?.by ? users.data?.find((u) => u.Id?.replace(/-/g, '').toLowerCase() === current.by)?.Name : undefined
  const when = current ? adminWhen(current.at, now, i18n.language) : ''
  const reach = current ? t(current.everyone ? 'web_admin_settings_reach_everyone_when' : 'web_admin_settings_reach_unset_when', { p1: when }) : ''

  const save = () =>
    put.mutate(
      { key: desc.key, value: pending?.value, everyone },
      {
        onSuccess: () => {
          setPending(null)
          setEveryone(false)
          notice(t('web_admin_settings_default_saved', { p1: title }), { kind: 'ok' })
        },
      },
    )

  return (
    <PersonSettingRow
      id={desc.key}
      changed={!!pending}
      name={
        <span className={styles.defaultName}>
          <span>{title}</span>
          {current && <span className={styles.note}>{t('web_admin_settings_builtin_was', { p1: text(desc, builtin) })}</span>}
          {current && (
            <AdminButton
              kind="text"
              className={styles.inlineAction}
              loading={remove.isPending}
              onClick={() => remove.mutate(desc.key, { onSuccess: () => notice(t('web_admin_settings_default_removed', { p1: title }), { kind: 'ok' }) })}
            >
              {t('web_admin_settings_back_builtin')}
            </AdminButton>
          )}
        </span>
      }
      control={
        <PrefValueEditor
          desc={desc}
          width={240}
          value={pending ? pending.value : value}
          onChange={(v) => setPending(JSON.stringify(v) === JSON.stringify(value) ? null : { value: v })}
        />
      }
      chip={
        current ? (
          <span className={styles.chipLine}>
            <SourceChip kind="default" label={t('web_admin_settings_chip_default')} tip={by ? t('web_admin_settings_changed_by', { p1: when, p2: by }) : when} />
            <span className={styles.note}>{reach}</span>
          </span>
        ) : (
          <SourceChip kind="builtin" label={t('web_admin_settings_chip_builtin')} tip={t('web_admin_settings_tip_builtin_default')} />
        )
      }
      below={
        pending && (
          <div className={styles.whoGets} data-settings-who-gets={desc.key}>
            <p className={styles.whoTitle}>{t('web_admin_settings_who_gets', { p1: isolate(text(desc, pending.value)) })}</p>
            <RadioList
              label={t('web_admin_settings_who_gets', { p1: isolate(text(desc, pending.value)) })}
              value={everyone ? 'everyone' : 'unset'}
              onChange={(v) => setEveryone(v === 'everyone')}
              items={[
                { value: 'unset', label: t('web_admin_settings_reaches_unset_long') },
                { value: 'everyone', label: t('web_admin_settings_reaches_everyone_long') },
              ]}
            />
            <div className={styles.whoButtons}>
              <AdminButton kind="text" onClick={() => setPending(null)}>
                {t('cancel')}
              </AdminButton>
              <AdminButton kind="primary" loading={put.isPending} onClick={save}>
                {t('web_admin_settings_save_default')}
              </AdminButton>
            </div>
          </div>
        )
      }
    />
  )
}

function PresetCard({ preset }: { preset: Preset }) {
  const { t } = useTranslation()
  const [picking, setPicking] = useState(false)
  return (
    <div className={styles.presetCard} data-settings-preset={preset.id}>
      <span className={styles.presetName}>{presetName(preset, t)}</span>
      <PresetParts preset={preset} />
      <div className={styles.presetButtons}>
        <AdminButton kind="primary" onClick={() => setPicking(true)}>
          {t('web_admin_settings_apply_to')}
        </AdminButton>
      </div>
      {picking && <PickPersonDialog preset={preset} onClose={() => setPicking(false)} />}
    </div>
  )
}

/** Choose one person (search, then a radio list); their settings page opens with the preset's Now → After before anything is saved. */
function PickPersonDialog({ preset, onClose }: { preset: Preset; onClose: () => void }) {
  const { t } = useTranslation()
  const go = useNavigate()
  const users = useUsersList()
  const [query, setQuery] = useState('')
  const people = useMemo(
    () =>
      (users.data ?? [])
        .map((u) => ({ id: u.Id ?? '', name: u.Name ?? '' }))
        .filter((u) => u.id && u.name)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [users.data],
  )
  const shown = people.filter((p) => p.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const [chosen, setChosen] = useState('')
  const pick = shown.some((p) => p.id === chosen) ? chosen : (shown[0]?.id ?? '')
  const pickName = people.find((p) => p.id === pick)?.name ?? ''
  return (
    <AdminDialog
      open
      onClose={onClose}
      title={t('web_admin_settings_apply_title', { p1: isolate(presetName(preset, t)) })}
      size="form"
      marker="settings-pick-person"
      buttons={
        <>
          <AdminButton kind="text" onClick={onClose}>
            {t('cancel')}
          </AdminButton>
          <AdminButton kind="primary" disabled={!pick} onClick={() => void go(nav.admin.userSettings(pick, { apply: preset.id }))}>
            {t('web_admin_settings_next')}
          </AdminButton>
        </>
      }
    >
      <div className={styles.dialogBody}>
        <TextInput value={query} onChange={setQuery} label={t('web_admin_settings_search_people')} placeholder={t('web_admin_settings_search_people')} width="full" />
        <div className={styles.peopleList} role="radiogroup" aria-label={t('web_admin_settings_person')}>
          {shown.map((p) => (
            <label key={p.id} className={styles.personChoice} data-selected={p.id === pick || undefined}>
              <input type="radio" name="settings-person" checked={p.id === pick} onChange={() => setChosen(p.id)} data-focusable />
              <Avatar name={p.name} id={p.id} size={28} />
              <span>{p.name}</span>
            </label>
          ))}
          {shown.length === 0 && <p className={styles.note}>{t('web_admin_settings_no_people')}</p>}
        </div>
        {pickName && <p className={styles.note}>{t('web_admin_settings_apply_next_note', { p1: isolate(pickName) })}</p>}
      </div>
    </AdminDialog>
  )
}
