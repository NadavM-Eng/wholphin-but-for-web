// Network (boards N-Network, N-Review): the warning that a wrong value can lock everyone out and the address this panel uses, every setting of the named configuration `network` in three panels with ↻ on those that need a restart and what a wrong value breaks; the Save bar's "Review changes" opens the review (each change old → new, errors that block, warnings, and a tick that you can still reach the server) before anything is saved.
import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../../api/session'
import { Switch } from '../../../ui/inputs/Switch'
import { adminKeys } from '../api/keys'
import { networkKeys, saveNetwork, useNetworkConfig } from '../api/network'
import { describeAdminError } from '../api/useAdminMutation'
import { useDraft } from '../api/useDraft'
import { BlockError, BlockLoading } from '../overview/BlockStates'
import { isForbiddenError } from '../shell/gate'
import { AdminButton } from '../ui/AdminButton'
import { AdminDialog } from '../ui/AdminDialog'
import { AdminForbidden } from '../ui/AdminForbidden'
import { CheckBox } from '../ui/CheckBox'
import { FormRow } from '../ui/FormRow'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { NumberField } from '../ui/NumberField'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelColumns } from '../ui/Panel'
import { SaveBar } from '../ui/SaveBar'
import { Select } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import styles from './Network.module.css'
import { fieldOf, NET_FIELDS, netChanges, netProblems, parseList, type NetField, type NetKey, type NetworkConfig, type Panel as PanelId } from './networkModel'

export default function NetworkPage() {
  const { t } = useTranslation()
  const api = useApi()
  const qc = useQueryClient()
  const config = useNetworkConfig()
  const draft = useDraft<NetworkConfig>(config.data)
  const [lists, setLists] = useState<Partial<Record<NetKey, string>>>({})
  const [reviewing, setReviewing] = useState(false)
  const [reachable, setReachable] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const c = draft.value
  const before = config.data
  const words = { on: t('web_admin_net_on'), off: t('web_admin_net_off'), empty: t('web_admin_net_empty'), allow: t('web_admin_net_filter_allow'), block: t('web_admin_net_filter_block') }
  const changes = useMemo(() => (before && c ? netChanges(before, c, words) : []), [before, c, words.on, words.off, words.empty, words.allow, words.block]) // eslint-disable-line react-hooks/exhaustive-deps
  const problems = useMemo(() => (before && c ? netProblems(c, before) : []), [before, c])
  if (config.isError && isForbiddenError(config.error)) return <AdminForbidden />

  const bar = <PageBar title={t('web_admin_shell_subject_network')} />
  if (!c || !before) {
    return (
      <DashPage name="network">
        {bar}
        {config.isError ? <BlockError onRetry={() => void config.refetch()} /> : <BlockLoading />}
      </DashPage>
    )
  }

  const errors = problems.filter((p) => p.level === 'error')
  const fieldError = (key: NetKey) => {
    const p = errors.find((x) => x.fields.includes(key))
    return p ? t(p.key) : null
  }
  const restartNeeded = changes.some((ch) => fieldOf(ch.key)?.restart)
  const risky = changes.some((ch) => fieldOf(ch.key)?.risky)
  const label = (f: NetField): ReactNode => (
    <>
      {t(`web_admin_net_f_${f.key}`)}
      {f.restart && (
        <span className={styles.restart} role="img" aria-label={t('web_admin_net_needs_restart')} data-tip={t('web_admin_net_needs_restart')}>
          <LineIcon name="refresh" size={14} />
        </span>
      )}
    </>
  )
  const control = (f: NetField) => {
    const v = c[f.key]
    const set = (x: unknown) => draft.set([f.key], x)
    const name = t(`web_admin_net_f_${f.key}`)
    switch (f.kind) {
      case 'port':
        return <NumberField value={(v as number | undefined) ?? null} onChange={(n) => set(n ?? 0)} label={name} min={1} max={65535} integer invalid={!!fieldError(f.key)} />
      case 'switch':
        return <Switch checked={!!v} onChange={set} label={name} />
      case 'filterMode':
        return <Select value={v ? 'block' : 'allow'} onChange={(x) => set(x === 'block')} options={[{ value: 'allow', label: words.allow }, { value: 'block', label: words.block }]} label={name} width={200} name={f.key} />
      case 'list':
        return (
          <TextInput
            value={lists[f.key] ?? ((v as string[] | undefined) ?? []).join(', ')}
            onChange={(x) => {
              setLists((l) => ({ ...l, [f.key]: x }))
              set(parseList(x))
            }}
            label={name}
            width={220}
            mono
            name={f.key}
          />
        )
      case 'password':
        return <TextInput value={(v as string | undefined) ?? ''} onChange={set} label={name} type="password" width={200} autoComplete="new-password" name={f.key} />
      default:
        return <TextInput value={(v as string | undefined) ?? ''} onChange={set} label={name} width={f.key === 'CertificatePath' ? 220 : 160} mono invalid={!!fieldError(f.key)} name={f.key} />
    }
  }
  const changedKeys = new Set(changes.map((ch) => ch.key))
  const rows = (panel: PanelId) =>
    NET_FIELDS.filter((f) => f.panel === panel).map((f) => (
      <FormRow key={f.key} label={label(f)} help={f.risky ? <span className={styles.risk}>{t(`web_admin_net_w_${f.key}`)}</span> : undefined} changed={changedKeys.has(f.key)} field={f.key} error={fieldError(f.key)}>
        {control(f)}
      </FormRow>
    ))

  const save = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      await saveNetwork(api, draft.changes)
      await Promise.all([qc.invalidateQueries({ queryKey: networkKeys.config() }), qc.invalidateQueries({ queryKey: adminKeys.systemInfo() })])
      draft.reset()
      setLists({})
      setReviewing(false)
      notice(t(restartNeeded ? 'web_admin_net_saved_restart' : 'web_admin_net_saved'))
    } catch (e) {
      setSaveError(describeAdminError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <DashPage name="network">
      {bar}
      <div className={styles.banner} role="note" data-admin-network-warning>
        <LineIcon name="warn" size={20} />
        <div>
          <strong>{t('web_admin_net_banner_title')}</strong>
          <span>{t('web_admin_net_banner_body')}</span>
          <span>
            {t('web_admin_net_banner_address')} <code className={styles.mono}>{api.basePath}</code>
          </span>
        </div>
      </div>
      <PanelColumns
        start={
          <>
            <Panel name="ports" title={t('web_admin_net_panel_ports')}>
              <div>{rows('ports')}</div>
            </Panel>
            <Panel name="addresses" title={t('web_admin_net_panel_addresses')}>
              <div>{rows('addresses')}</div>
            </Panel>
          </>
        }
        end={
          <Panel name="remote" title={t('web_admin_net_panel_remote')}>
            <div>{rows('remote')}</div>
          </Panel>
        }
      />
      <SaveBar
        busy={saving}
        error={saveError}
        dirty={draft.dirty}
        changeCount={changes.length}
        names={changes.map((ch) => t(`web_admin_net_f_${ch.key}`))}
        saving={saving}
        saveLabel={t('web_admin_net_review')}
        onSave={() => {
          setReachable(false)
          setReviewing(true)
        }}
        onDiscard={() => {
          draft.reset()
          setLists({})
        }}
        blocker={draft.blocker}
      />
      <AdminDialog
        open={reviewing}
        onClose={() => setReviewing(false)}
        title={t('web_admin_net_review_title')}
        icon="warn"
        size="form"
        busy={saving}
        marker="admin-network-review"
        buttons={
          <>
            <AdminButton kind="text" onClick={() => setReviewing(false)} disabled={saving}>
              {t('web_admin_net_back')}
            </AdminButton>
            <AdminButton kind="primary" onClick={() => void save()} disabled={errors.length > 0 || (risky && !reachable)} loading={saving} data-admin-network-save>
              {t('web_admin_net_save')}
            </AdminButton>
          </>
        }
      >
        <ul className={styles.changes}>
          {changes.map((ch) => (
            <li key={ch.key} className={styles.change} data-admin-network-change={ch.key}>
              <span>{t(`web_admin_net_f_${ch.key}`)}</span>
              <span className={styles.values} dir="ltr">
                <s>{ch.before}</s> → {ch.after}
              </span>
            </li>
          ))}
        </ul>
        {errors.map((p) => (
          <p key={p.key} className={styles.problem} data-level="error" role="alert">
            <LineIcon name="error" size={18} />
            {t(p.key)}
          </p>
        ))}
        {problems
          .filter((p) => p.level === 'warn')
          .map((p) => (
            <p key={p.key} className={styles.problem} data-level="warn">
              <LineIcon name="warn" size={18} />
              {t(p.key)}
            </p>
          ))}
        {restartNeeded && (
          <p className={styles.problem} data-level="warn">
            <LineIcon name="warn" size={18} />
            {t('web_admin_net_review_restart')}
          </p>
        )}
        {risky && (
          <div className={styles.reach}>
            <CheckBox checked={reachable} onChange={setReachable} marker="reachable">
              {t('web_admin_net_reachable')}
            </CheckBox>
          </div>
        )}
        {saveError && (
          <p className={styles.problem} data-level="error" role="alert">
            <LineIcon name="error" size={18} />
            {saveError}
          </p>
        )}
      </AdminDialog>
    </DashPage>
  )
}
