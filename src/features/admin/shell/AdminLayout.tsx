// Layout of every admin page: the page itself on a full-width scrolling area (each page's top bar carries the restart line, design D), at the interface scale the boards were drawn at.
import { useLayoutEffect } from 'react'
import { Outlet, useMatch } from 'react-router'
import { setAutoScaleOverride } from '../../../theme/scale'
import styles from './AdminLayout.module.css'
import { useAdminLive } from '../api/adminSocket'
import { useAdminRefreshOnReturn } from '../api/refreshOnReturn'
import { useAdminDisplay } from './displayStore'
import { NoticeStack } from '../ui/NoticeStack'
import { TipLayer } from '../ui/TipLayer'

export function AdminLayout() {
  useAdminLive()
  useAdminRefreshOnReturn()
  // the admin pages keep the size their boards were approved at (1440 CSS px, scale 1) on every screen width
  useLayoutEffect(() => {
    setAutoScaleOverride(1)
    return () => setAutoScaleOverride(null)
  }, [])
  const overview = useMatch('/admin') != null
  const [display] = useAdminDisplay()
  return (
    <div className={styles.layout} data-admin-layout data-overview={overview || undefined} data-admin-row-lines={display.rowLines || undefined}>
      <div className={styles.row}>
        <div className={styles.page}>
          <Outlet />
        </div>
      </div>
      <TipLayer />
      <NoticeStack />
    </div>
  )
}
