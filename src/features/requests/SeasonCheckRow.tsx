// A row of the seasons dialog: an 18x18 square box (ticked, a dash for "All seasons" when only some are, or a grey locked tick), the label, the episode count and the season's status.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { CalIcon } from '../calendar/CalIcon'
import cal from '../calendar/calendar.module.css'
import styles from './SeasonCheckRow.module.css'

export type SeasonCheckRowProps = {
  label: ReactNode
  state: 'on' | 'off' | 'mixed'
  /** Already requested or in the library: drawn ticked and grey, cannot change. */
  locked?: boolean
  /** The row cannot change, though it is not a locked season (a service that takes whole shows only). */
  fixed?: boolean
  onToggle: () => void
  episodes?: string | null
  status?: ReactNode
  /** "All seasons": the label in medium weight. */
  strong?: boolean
  'data-request-season'?: string
}

export function SeasonCheckRow({ label, state, locked, fixed, onToggle, episodes, status, strong, ...rest }: SeasonCheckRowProps) {
  const still = locked || fixed
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state === 'mixed' ? 'mixed' : state === 'on'}
      aria-disabled={still || undefined}
      data-focusable
      data-request-season={rest['data-request-season']}
      data-locked={locked || undefined}
      className={clsx(cal.interactive, styles.row, locked && styles.locked)}
      onClick={() => !still && onToggle()}
    >
      <span className={clsx(styles.box, state !== 'off' && styles.on, locked && styles.lockedBox)}>
        {state === 'on' && <CalIcon name="check" size={14} strokeWidth={3} />}
        {state === 'mixed' && <CalIcon name="dash" size={14} strokeWidth={3} />}
      </span>
      <span className={clsx(styles.label, strong && styles.strong)}>{label}</span>
      {episodes !== undefined && <span className={styles.episodes}>{episodes}</span>}
      {status !== undefined && <span className={styles.status}>{status}</span>}
    </button>
  )
}
