// The column of a person's setting rows; it stacks them on a narrow panel (container query in PersonSettingRow.module.css).
import type { ReactNode } from 'react'
import styles from './PersonSettingRow.module.css'

export function PersonSettingRows({ children }: { children: ReactNode }) {
  return <div className={styles.rows}>{children}</div>
}
