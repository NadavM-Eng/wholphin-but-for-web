// The quick-action buttons in the Overview's header as quiet text buttons with the pages' own line icons, the ones the user chose in their order, and "Customise"; actions ask first where the registry says so.
import { useIsMutating } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { notice } from '../ui/notices'
import { AdminConfirm } from '../ui/AdminConfirm'
import { RestartDialog, ShutdownDialog } from './PowerDialogs'
import { POWER_MUTATION_KEY } from '../api/serverActions'
import { AdminButton, type AdminButtonKind } from '../ui/AdminButton'
import { dpCss } from '../../../theme/scale'
import { QuickActionsDialog } from './QuickActionsDialog'
import { QuickIcon } from './QuickIcon'
import { quickActionById, isActionAvailable, resolveQuickActions, type QuickAction } from './quickActions'
import styles from './QuickActionsRow.module.css'
import { useSavedQuickActions } from './quickActionsStore'
import { useQuickActionRunners } from './useQuickActionRunners'

export function QuickActionsRow() {
  const { t } = useTranslation()
  const [saved, save] = useSavedQuickActions()
  const runners = useQuickActionRunners()
  const [pending, setPending] = useState<QuickAction | null>(null)
  const [customising, setCustomising] = useState(false)
  // Restart and Shut down share one pending state with the banner's Restart button
  const powerBusy = useIsMutating({ mutationKey: POWER_MUTATION_KEY }) > 0

  const actions = resolveQuickActions(saved)
    .map((id) => quickActionById(id))
    .filter((a): a is QuickAction => a !== undefined)

  // every action is a quiet text button (mockup A2: the restart line's Restart is the only filled one); a dangerous one in the error colour
  const quiet = (a: QuickAction): AdminButtonKind => (a.kind === 'danger' ? 'textDanger' : 'text')

  const run = (a: QuickAction) => {
    if (a.run) runners[a.run]()
  }

  const press = (a: QuickAction) => {
    if (a.confirm) setPending(a)
    else run(a)
  }

  return (
    <div className={styles.row} role="toolbar" aria-label={t('web_admin_shell_qa_toolbar')} data-admin-quick-actions>
      {actions.map((a) => {
        const available = isActionAvailable(a)
        const label = t(a.labelKey)
        const content = (
          <>
            <QuickIcon name={a.icon} />
            {label}
          </>
        )
        // An action with a route opens it once its subject is built; until then it says so.
        const button =
          a.route && available ? (
            <AdminButton kind={quiet(a)} to={a.route()} className={styles.action} data-admin-action={a.id}>
              {content}
            </AdminButton>
          ) : (
            <AdminButton
              kind={quiet(a)}
              className={styles.action}
              data-admin-action={a.id}
              disabled={powerBusy && (a.run === 'restart' || a.run === 'shutdown')}
              onClick={() => (available ? press(a) : notice(t('web_admin_shell_qa_unavailable'), { kind: 'info' }))}
            >
              {content}
            </AdminButton>
          )
        // no rules between the actions: no other bar has them (audit F07)
        return (
          <span key={a.id} className={styles.item}>
            {button}
          </span>
        )
      })}
      <AdminButton kind="textMuted" className={styles.action} onClick={() => setCustomising(true)} data-admin-action="customise">
        <CustomiseIcon />
        {t('web_admin_shell_qa_customise')}
      </AdminButton>
      <RestartDialog
        open={pending?.run === 'restart'}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) run(pending)
          setPending(null)
        }}
      />
      <ShutdownDialog
        open={pending?.run === 'shutdown'}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) run(pending)
          setPending(null)
        }}
      />
      <AdminConfirm
        open={pending != null && pending.run !== 'restart' && pending.run !== 'shutdown'}
        tone={pending?.kind === 'danger' ? 'danger' : 'default'}
        title={pending?.confirm ? t(pending.confirm.titleKey) : ''}
        body={pending?.confirm ? t(pending.confirm.bodyKey) : null}
        cancelLabel={t('web_admin_api_cancel')}
        confirmLabel={pending?.confirm ? t(pending.confirm.confirmKey) : ''}
        typedConfirm={
          pending?.confirm?.typed
            ? { phrase: t(pending.confirm.typed.phraseKey), label: t(pending.confirm.typed.labelKey) }
            : undefined
        }
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) run(pending)
          setPending(null)
        }}
      />
      <QuickActionsDialog
        open={customising}
        chosen={actions.map((a) => a.id)}
        onClose={() => setCustomising(false)}
        onSave={(ids) => {
          save(ids)
          setCustomising(false)
        }}
      />
    </div>
  )
}

/** The sliders icon of "Customise" (mockup A2). */
function CustomiseIcon() {
  return (
    <svg viewBox="0 0 24 24" width={dpCss(18)} height={dpCss(18)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" style={{ flex: 'none' }}>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  )
}
