// The calm "Coming soon" notice that "Create an account" shows until sign-up exists: ask whoever runs this server, and OK.
import { useTranslation } from 'react-i18next'
import { CalmNotice } from './CalmNotice'

export type SignUpSoonNoticeProps = {
  onClose: () => void
}

/** It replaces the button that was pressed, so focus moves to its OK. */
export function SignUpSoonNotice({ onClose }: SignUpSoonNoticeProps) {
  const { t } = useTranslation()
  return <CalmNotice title={t('web_login_create_soon_title')} body={t('web_login_create_soon_body')} onClose={onClose} takeFocus data-signup-soon />
}
