// Applying a preset to one person (board ST-Person-States 3): a Now → After table with unchanged rows greyed, how many change, a note on the Jellyfin languages, then "Apply to <name>"; a failure says which part.
import type { UserConfiguration } from '@jellyfin/sdk/lib/generated-client/models'
import { useTranslation } from 'react-i18next'
import type { Layers } from '../../../api/settingsCatalog/layers'
import type { JellyfinField, Preset } from '../../../api/settingsCatalog/types'
import { JELLYFIN_FIELDS } from '../../../api/settingsCatalog/types'
import type { PreferenceKey } from '../../../stores/preferences.gen'
import { describeAdminError } from '../api/useAdminMutation'
import { AdminButton } from '../ui/AdminButton'
import { AdminDialog } from '../ui/AdminDialog'
import { notice } from '../ui/notices'
import { ApplyError, useApplyPreset } from './settingsQueries'
import { isolate, personValue, portableGroups, presetName } from './settingsModel'
import styles from './ApplyPresetDialog.module.css'
import { useJellyfinText } from './useJellyfinText'
import { useValueText } from './useValueText'

/** The app's own "use your profile setting" overrides: listed only when they change (otherwise they only repeat the Jellyfin rows). */
const PROFILE_OVERRIDES: ReadonlySet<string> = new Set(['preferredAudioLang', 'preferredSubtitleLang', 'subtitleMode'])

export type ApplyPresetDialogProps = {
  userId: string
  personName: string
  preset: Preset
  layers: Layers
  config: UserConfiguration | undefined
  onClose: () => void
}

interface Line {
  key: string
  setting: string
  now: string
  after: string
  changes: boolean
}

export function ApplyPresetDialog({ userId, personName, preset, layers, config, onClose }: ApplyPresetDialogProps) {
  const { t } = useTranslation()
  const text = useValueText()
  const jf = useJellyfinText()
  const apply = useApplyPreset(userId)
  const all = portableGroups().flatMap((g) => g.settings)
  const name = isolate(presetName(preset, t))

  const lines: Line[] = []
  for (const [k, to] of Object.entries(preset.prefs)) {
    const d = all.find((s) => s.key === k)
    if (!d) continue
    const from = personValue(k as PreferenceKey, layers).value
    const changes = JSON.stringify(from) !== JSON.stringify(to)
    if (!changes && PROFILE_OVERRIDES.has(k)) continue
    lines.push({ key: k, setting: t(d.titleKey), now: text(d, from), after: text(d, to), changes })
  }
  for (const f of JELLYFIN_FIELDS) {
    if (!(f in preset.jellyfin)) continue
    const to = preset.jellyfin[f]
    const from = (config as Record<JellyfinField, unknown> | undefined)?.[f]
    lines.push({ key: f, setting: jf.label(f), now: jf.value(f, from), after: jf.value(f, to), changes: (from ?? '') !== (to ?? '') })
  }
  const count = lines.filter((l) => l.changes).length

  const run = () =>
    apply.mutate(preset, {
      onSuccess: () => {
        notice(t('web_admin_settings_applied', { p1: name, p2: personName }), { kind: 'ok' })
        onClose()
      },
      onError: (e) => {
        const step = e instanceof ApplyError ? e.step : 'app'
        const why = describeAdminError(e instanceof ApplyError ? e.cause : e)
        // Jellyfin's part failed: nothing was changed; the app part failed after it: Jellyfin's settings are already set
        notice(t(step === 'jellyfin' ? 'web_admin_settings_apply_failed_jf' : 'web_admin_settings_apply_failed_app', { p1: why }), { kind: 'error' })
      },
    })

  return (
    <AdminDialog
      open
      onClose={onClose}
      title={t('web_admin_settings_apply_question', { p1: name, p2: personName })}
      size="form"
      busy={apply.isPending}
      marker="settings-apply"
      buttons={
        <>
          <AdminButton kind="text" onClick={onClose}>
            {t('cancel')}
          </AdminButton>
          <AdminButton kind="primary" loading={apply.isPending} onClick={run}>
            {t('web_admin_settings_apply_to_person', { p1: personName })}
          </AdminButton>
        </>
      }
    >
      <div className={styles.body}>
        <p className={styles.lead}>{count === 0 ? t('web_admin_settings_apply_nothing') : t('web_admin_settings_apply_count', { count, p1: personName })}</p>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={styles.th}>{t('web_admin_settings_col_setting')}</th>
              <th scope="col" className={styles.th}>{t('web_admin_settings_col_now')}</th>
              <th aria-hidden="true" className={styles.th} />
              <th scope="col" className={styles.th}>{t('web_admin_settings_col_after')}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.key} data-changes={l.changes || undefined} data-apply-line={l.key}>
                <td>{l.setting}</td>
                <td>
                  <bdi>{l.now}</bdi>
                </td>
                <td className={styles.arrow} aria-hidden="true">
                  ›
                </td>
                <td className={styles.after}>{l.changes ? <bdi>{l.after}</bdi> : t('web_admin_settings_no_change')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {Object.keys(preset.jellyfin).length > 0 && <p className={styles.note}>{t('web_admin_settings_apply_jf_note', { p1: personName })}</p>}
      </div>
    </AdminDialog>
  )
}
