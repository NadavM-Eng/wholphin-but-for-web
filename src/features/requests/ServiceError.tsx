// "The request service didn't answer" with Try again (the Seerr connection, the search or the list failed).
import { useTranslation } from 'react-i18next'
import { CalButton } from '../calendar/CalButton'
import { CalIcon } from '../calendar/CalIcon'
import { RequestState } from './RequestState'

export function ServiceError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <RequestState icon="warning" tone="error" title={t('web_request_error_title')} body={t('web_request_error_body')} state="error">
      <CalButton variant="filled" icon={<CalIcon name="refresh" size={16} />} onClick={onRetry} data-request-retry>
        {t('web_request_try_again')}
      </CalButton>
    </RequestState>
  )
}
