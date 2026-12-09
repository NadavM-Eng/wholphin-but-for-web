// One row of a person's settings page (board ST-Person): name | control | source chip | action; a waiting change gets a gold start edge and a faint gold background. Rows stack on a narrow panel.
import type { ReactNode } from 'react'
import styles from './PersonSettingRow.module.css'

export type PersonSettingRowProps = {
  name: ReactNode
  control: ReactNode
  chip?: ReactNode
  action?: ReactNode
  changed?: boolean
  /** data-person-setting: the preference key or the Jellyfin field */
  id: string
  /** a full-width part under the row (the defaults page's "Who gets …?") */
  below?: ReactNode
}

export function PersonSettingRow({ name, control, chip, action, changed, id, below }: PersonSettingRowProps) {
  return (
    <div className={styles.row} data-person-setting={id} data-changed={changed || undefined}>
      <span className={styles.name}>{name}</span>
      <span className={styles.control}>{control}</span>
      <span className={styles.chip}>{chip}</span>
      <span className={styles.action}>{action}</span>
      {below && <div className={styles.below}>{below}</div>}
    </div>
  )
}
