// The centred "nothing yet" block of the Live TV panels (board L-LiveTv-empty): an icon, a title, a quiet line and the action.
import type { ReactNode } from 'react'
import styles from './LiveTv.module.css'

export function EmptyBlock({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children?: ReactNode }) {
  return (
    <div className={styles.emptyBlock} data-admin-livetv-empty>
      <svg className={styles.emptyIcon} viewBox="0 0 24 24" aria-hidden="true">
        {icon}
      </svg>
      <span className={styles.emptyTitle}>{title}</span>
      <span className={styles.quiet}>{text}</span>
      {children && <span className={styles.emptyAction}>{children}</span>}
    </div>
  )
}
