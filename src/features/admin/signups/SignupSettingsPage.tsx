// Admin › Users › Sign-up settings (board SA-More): sign-ups open and "Forgot password?" requests open (both off at first), the two waiting list limits, wrong passwords before a new account locks (never by default, O-95), and what is fixed for now as plain text ("Who are you?" required, the form's languages, email switched off, new accounts hidden from the sign-in screen).
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SignupSettings } from '../../../api/signup'
import { nav } from '../../../app/nav'
import { AdminSwitch } from '../ui/AdminSwitch'
import { BlockError, BlockLoading } from '../overview/BlockStates'
import { EmptyState } from '../ui/EmptyState'
import { notice } from '../ui/notices'
import { NumberField } from '../ui/NumberField'
import { DashPage, PageBar } from '../ui/PageBar'
import { Panel, PanelGrid } from '../ui/Panel'
import { SettingRow } from '../ui/SettingRow'
import { signupAvailable, useChangeSignupSettings, useSetSignupsOpen, useSignupSettings, useSignupsLive } from './signupQueries'
import { languageName } from './signupsModel'
import styles from './Signups.module.css'

/** A limit is saved this long after the last keystroke. */
const SAVE_AFTER_MS = 700

type LimitKey = 'maxPending' | 'maxPendingResets' | 'lockoutAfter'

export default function SignupSettingsPage() {
  const { t } = useTranslation()
  useSignupsLive()
  const settings = useSignupSettings(true)
  const setOpen = useSetSignupsOpen()
  const setResetOpen = useChangeSignupSettings<boolean>((resetOpen, s) => ({ ...s, resetOpen }))
  const s = settings.data

  const bar = <PageBar title={t('web_admin_signups_settings')} parent={{ label: t('web_admin_users_title'), to: nav.admin.users() }} />
  if (settings.isError && s === undefined) {
    return (
      <DashPage name="signup-settings">
        {bar}
        <BlockError onRetry={() => void settings.refetch()} />
      </DashPage>
    )
  }
  if (s === null || !signupAvailable()) {
    return (
      <DashPage name="signup-settings">
        {bar}
        <EmptyState icon="empty" title={t('web_admin_signups_absent')} hint={t('web_admin_signups_absent_hint')} />
      </DashPage>
    )
  }

  return (
    <DashPage name="signup-settings">
      {bar}
      <PanelGrid>
        <Panel name="signup-settings" span={6} title={t('web_admin_signups_settings')}>
          {!s ? (
            <BlockLoading />
          ) : (
            <div className={styles.settings}>
              <SettingRow label={t('web_admin_signups_open')}>
                <AdminSwitch
                  checked={s.open}
                  disabled={setOpen.isPending}
                  label={t('web_admin_signups_open')}
                  onChange={(next) => setOpen.mutate(next, { onSuccess: (saved) => notice(t(saved.open ? 'web_admin_signups_opened' : 'web_admin_signups_closed')) })}
                />
              </SettingRow>
              <LimitRow settings={s} field="maxPending" label={t('web_admin_signups_limit')} />
              <SettingRow label={t('web_admin_signups_reset_open')}>
                <AdminSwitch
                  checked={s.resetOpen}
                  disabled={setResetOpen.isPending}
                  label={t('web_admin_signups_reset_open')}
                  onChange={(next) =>
                    setResetOpen.mutate(next, { onSuccess: (saved) => notice(t(saved.resetOpen ? 'web_admin_signups_reset_opened' : 'web_admin_signups_reset_closed')) })
                  }
                />
              </SettingRow>
              <LimitRow settings={s} field="maxPendingResets" label={t('web_admin_signups_reset_limit')} />
              <LimitRow settings={s} field="lockoutAfter" label={t('web_admin_signups_lockout')} help={t('web_admin_signups_lockout_help')} emptyMeans={-1} placeholder={t('web_admin_signups_lockout_never')} />
              <SettingRow label={t('web_admin_signups_note_setting')} as="div">
                <span className={styles.fixed}>{t('web_admin_signups_required')}</span>
              </SettingRow>
              <SettingRow label={t('web_admin_signups_languages')} as="div">
                <span className={styles.fixed}>{s.languages.map(languageName).join(', ')}</span>
              </SettingRow>
              <SettingRow label={t('web_admin_signups_email_setting')}>
                <AdminSwitch checked={s.askEmail} disabled label={t('web_admin_signups_email_setting')} />
              </SettingRow>
              <SettingRow label={t('web_admin_signups_hidden_setting')} as="div">
                <span className={styles.fixed}>{t('web_admin_signups_hidden_value')}</span>
              </SettingRow>
            </div>
          )}
        </Panel>
      </PanelGrid>
    </DashPage>
  )
}

/**
 * A number setting, saved shortly after typing stops, then "Saved". With `emptyMeans`, an empty field stands for that
 * value (the lockout's -1, "never") and shows `placeholder`.
 */
function LimitRow({ settings, field, label, help, emptyMeans, placeholder }: { settings: SignupSettings; field: LimitKey; label: string; help?: string; emptyMeans?: number; placeholder?: string }) {
  const { mutate: save } = useChangeSignupSettings<number>((value, s) => ({ ...s, [field]: value }))
  // undefined: nothing typed; a number: the value to save (an emptied field saves `emptyMeans`)
  const [draft, setDraft] = useState<number | undefined>(undefined)
  const [saved, setSaved] = useState(false)
  const current = settings[field]
  const shown = emptyMeans != null && current === emptyMeans ? null : current

  useEffect(() => {
    // while typing, the field may pass a number outside 1-1000 (it clamps on blur): wait for a valid one
    if (draft === undefined || draft === current || !(draft === emptyMeans || (draft >= 1 && draft <= 1000))) return
    const id = setTimeout(
      () =>
        save(draft, {
          onSuccess: () => {
            setDraft(undefined)
            setSaved(true)
          },
        }),
      SAVE_AFTER_MS,
    )
    return () => clearTimeout(id)
  }, [draft, current, save, emptyMeans])

  return (
    <SettingRow label={label} help={help} saved={saved && draft === undefined}>
      <NumberField
        value={draft === undefined ? shown : emptyMeans != null && draft === emptyMeans ? null : draft}
        onChange={(v) => {
          setSaved(false)
          if (v != null) setDraft(v)
          else if (emptyMeans != null) setDraft(emptyMeans)
        }}
        placeholder={placeholder}
        label={label}
        min={1}
        max={1000}
        integer
      />
    </SettingRow>
  )
}
