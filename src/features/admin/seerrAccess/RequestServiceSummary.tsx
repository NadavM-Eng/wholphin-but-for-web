// The "Request service (Seerr)" panel on Admin › Server: whether Seerr is connected (or what is wrong), Jellyfin accounts linked to two Seerr accounts, and "Open" to the Request service page. Absent where the server has no Seerr access.
import { useTranslation } from 'react-i18next'
import { nav } from '../../../app/nav'
import { LineIcon } from '../ui/LineIcon'
import { Panel } from '../ui/Panel'
import { PanelLink } from '../ui/PanelLink'
import { STATE_KEY, stateTone } from './accessModel'
import { accessAdminApi, useSeerrConnection } from './accessQueries'
import styles from './SeerrConnection.module.css'

export function RequestServiceSummary() {
  const { t } = useTranslation()
  const connection = useSeerrConnection()
  const c = connection.data
  if (accessAdminApi() == null || !c) return null
  const tone = stateTone(c.state)
  return (
    <Panel name="request-service-summary" title={t('web_admin_seerr_card_title')} end={<PanelLink to={nav.admin.requestService()}>{t('web_admin_seerr_open')}</PanelLink>}>
      <div className={styles.body}>
        <p className={tone === 'good' ? styles.good : tone === 'bad' ? styles.bad : styles.fixed} data-admin-seerr-state={c.state}>
          {tone !== 'off' && <LineIcon name={tone === 'good' ? 'ok' : 'warn'} />}
          <span>{t(STATE_KEY[c.state])}</span>
        </p>
        {(c.duplicateLinks ?? 0) > 0 && (
          <p className={styles.bad} data-admin-seerr-duplicates>
            <LineIcon name="warn" />
            <span>{t('web_admin_seerr_duplicates', { count: c.duplicateLinks ?? 0 })}</span>
          </p>
        )}
      </div>
    </Panel>
  )
}
