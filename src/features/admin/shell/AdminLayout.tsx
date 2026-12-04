// Layout of every admin page: the page itself on a full-width scrolling area (each page's top bar carries the restart line, design D), at the interface scale the boards were drawn at.
import { useLayoutEffect } from 'react'
import { Outlet, useMatch } from 'react-router'
import { setAutoScaleOverride } from '../../../theme/scale'
import styles from './AdminLayout.module.css'
import { useAdminLive } from '../api/adminSocket'

export function AdminLayout() {
  useAdminLive()
  // the admin pages keep the size their boards were approved at (1440 CSS px, scale 1) on every screen width
  useLayoutEffect(() => {
    setAutoScaleOverride(1)
    return () => setAutoScaleOverride(null)
  }, [])
  const overview = useMatch('/admin') != null
  return (
    <div className={styles.layout} data-admin-layout data-overview={overview || undefined}>
      <div className={styles.row}>
        <div className={styles.page}>
          <Outlet />
        </div>
      </div>
    </div>
  )
}
