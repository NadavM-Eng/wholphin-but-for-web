// The panel states every admin section shares (components sheet K-Tables "Panel states"): grey rows while it first loads, a quiet "nothing here" with an icon, and an error with the reason and Retry.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AdminButton } from '../ui/AdminButton'
import { EmptyState, type EmptyStateIcon } from '../ui/EmptyState'
import { LineIcon } from '../ui/LineIcon'
import { PanelSkeleton } from '../ui/Panel'

export function BlockLoading({ rows = 3 }: { rows?: number }) {
  return <PanelSkeleton rows={rows} />
}

export function BlockEmpty({ text, hint, icon = 'empty', action }: { text: string; hint?: string; icon?: EmptyStateIcon; action?: ReactNode }) {
  return <EmptyState title={text} hint={hint} icon={icon} action={action} />
}

export function BlockError({ onRetry, reason }: { onRetry: () => void; reason?: string }) {
  const { t } = useTranslation()
  return (
    <EmptyState
      icon="error"
      title={t('web_admin_overview_error')}
      hint={reason}
      action={
        <AdminButton kind="text" onClick={onRetry}>
          <LineIcon name="refresh" />
          {t('web_admin_overview_retry')}
        </AdminButton>
      }
    />
  )
}
