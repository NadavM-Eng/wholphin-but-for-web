// The search results of Request content: "Results for "harbor"", one row per film or show (the previous rows stay, faded, while the next search loads), or "Nothing found".
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import { FoundRow } from './FoundRow'
import type { RequestKind } from './KindSwitch'
import { ofKind } from './kindFilter'
import { LoadingRows } from './LoadingRows'
import { useRequestSearch } from './requestQueries'
import styles from './RequestsPage.module.css'
import { RequestState } from './RequestState'
import { isolate } from './requestText'
import { ServiceError } from './ServiceError'

export function ResultsList({ q, kind }: { q: string; kind: RequestKind }) {
  const { t } = useTranslation()
  const search = useRequestSearch(q)
  const keep = ofKind(kind)
  const items = (search.data ?? []).filter((i) => keep(i.type))
  if (search.isPending) return <LoadingRows />
  if (search.isError && !search.data) return <ServiceError onRetry={() => void search.refetch()} />
  if (items.length === 0 && !search.isPlaceholderData)
    return <RequestState icon="search" title={t('web_request_no_results_title', { q: isolate(q) })} body={t('web_request_no_results_body')} state="empty-search" />
  return (
    <section className={clsx(styles.section, search.isPlaceholderData && styles.stale)} aria-busy={search.isPlaceholderData || undefined} data-request-list="results">
      <h2 className={styles.resultsFor}>{t('web_request_results_for', { q: isolate(q) })}</h2>
      {items.map((item) => (
        <FoundRow key={`${item.type}:${item.id}`} item={item} />
      ))}
      <div className={styles.closing} />
    </section>
  )
}
