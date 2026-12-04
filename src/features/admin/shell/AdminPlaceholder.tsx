// Stand-in body of an admin route whose real page is not built yet: title, breadcrumb and one line.
import { useTranslation } from 'react-i18next'
import { AdminPage } from '../ui/AdminPage'

export type AdminPlaceholderProps = {
  titleKey: string
  parentKey?: string
  parentTo?: string
}

export function AdminPlaceholder({ titleKey, parentKey, parentTo }: AdminPlaceholderProps) {
  const { t } = useTranslation()
  const crumbs = parentKey ? [{ label: t(parentKey), to: parentTo }, { label: t(titleKey) }] : [{ label: t(titleKey) }]
  return (
    <AdminPage title={t(titleKey)} crumbs={crumbs} subtitle={t('web_admin_shell_coming_soon')} />
  )
}
