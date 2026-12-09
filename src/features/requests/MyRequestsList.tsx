// "Your requests" of Request content (nothing typed): the person's own requests, newest first, or "You haven't requested anything yet".
import { useTranslation } from 'react-i18next'
import type { MediaRequest } from '../../api/seerr'
import type { RequestKind } from './KindSwitch'
import { ofKind } from './kindFilter'
import { LoadingRows } from './LoadingRows'
import { MyRequestRow } from './MyRequestRow'
import { useMyRequests } from './requestQueries'
import styles from './RequestsPage.module.css'
import { RequestState } from './RequestState'
import { ServiceError } from './ServiceError'

const usable = (r: MediaRequest): r is MediaRequest & { type: 'movie' | 'tv'; media: { tmdbId: number } } =>
  r.media?.tmdbId != null && (r.type === 'movie' || r.type === 'tv')

export function MyRequestsList({ kind }: { kind: RequestKind }) {
  const { t } = useTranslation()
  const my = useMyRequests()
  const keep = ofKind(kind)
  if (my.isPending) return <LoadingRows />
  if (my.isError) return <ServiceError onRetry={() => void my.refetch()} />
  const list = my.data.filter(usable).filter((r) => keep(r.type))
  if (list.length === 0)
    return <RequestState icon="calendar" title={t('web_request_your_requests')} body={t('web_request_empty_requests')} state="no-requests" />
  return (
    <section className={styles.section} data-request-list="mine">
      <h2 className={styles.yours}>{t('web_request_your_requests')}</h2>
      {list.map((r) => (
        <MyRequestRow key={r.id} request={r} type={r.type} id={r.media.tmdbId} />
      ))}
      <div className={styles.closing} />
    </section>
  )
}
