// The Overview's "Disks" panel: one line per disk the server reports, named by every library on it (· free of total, bar, percent; the error colour from 90% full), libraries on shares the server cannot measure listed after, four lines, then "+N more disks"; its link leads to Server › Paths and storage.
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { nav } from '../../../app/nav'
import { useStorage } from '../api/queries'
import { diskUsages, unmeasuredLibraries } from '../api/useAttention'
import { AdminButton } from '../ui/AdminButton'
import { BlockEmpty, BlockError, BlockLoading } from './BlockStates'
import styles from './Overview.module.css'
import { subjectLink } from './overviewModel'
import { Panel } from '../ui/Panel'
import dash from './Dash.module.css'
import { STORAGE_ID } from './sectionIds'
import { VolumeItem } from './VolumeItem'

/** Volumes shown before "+N more volumes" (design D). */
export const VOLUME_ROWS = 4

export function VolumesSection() {
  const { t } = useTranslation()
  const query = useStorage()
  const disks = useMemo(() => diskUsages(query.data), [query.data])
  const unmeasured = useMemo(() => unmeasuredLibraries(query.data), [query.data])
  // volumes are managed under Server (paths and storage): the link shows once that subject is built
  const manage = subjectLink('server', nav.admin.server())
  const [all, setAll] = useState(false)
  const hidden = disks.length + unmeasured.length - VOLUME_ROWS
  return (
    <Panel
      id={STORAGE_ID}
      name="volumes"
      span={6}
      title={t('web_admin_overview_storage')}
      end={
        manage ? (
          <AdminButton kind="text" to={manage} className={dash.headLink}>
            {t('web_admin_server_paths')}
          </AdminButton>
        ) : undefined
      }
    >
      {query.isError && !query.data ? (
        <BlockError onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <BlockLoading />
      ) : disks.length === 0 ? (
        <BlockEmpty text={t('web_admin_overview_storage_empty')} />
      ) : (
        <>
          <ul className={styles.list}>
            {(all ? disks : disks.slice(0, VOLUME_ROWS)).map((d) => (
              <VolumeItem key={d.path} disk={d} />
            ))}
            {(all || disks.length < VOLUME_ROWS) &&
              unmeasured.map((u) => (
                <li key={u.path} className={styles.volume} data-admin-disk-unmeasured data-admin-row>
                  <span className={`${styles.volumeName} ${styles.unmeasuredName} ${styles.wrapName}`} dir="auto">
                    {u.name}
                    <span className={`${styles.secondary} ${styles.muted}`}> · {t('web_admin_overview_volume_unmeasured')}</span>
                  </span>
                </li>
              ))}
          </ul>
          {hidden > 0 && (
            <button type="button" className={dash.moreLink} aria-expanded={all} onClick={() => setAll((a) => !a)} data-focusable data-admin-more="volumes">
              {all ? t('web_admin_overview_fewer') : t('web_admin_overview_more_volumes', { count: hidden })}
            </button>
          )}
        </>
      )}
    </Panel>
  )
}
