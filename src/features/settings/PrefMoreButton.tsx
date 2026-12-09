// The quiet "more" button at the end of a Settings row (board ST-App-Rows): opens the row's menu; on a computer it shows on hover and focus, on touch it is always there.
import { MaterialIcon } from '../../ui'
import styles from './Preference.module.css'

/**
 * For the pointer and touch only: it is not a stop for the arrow keys or Tab (no `data-focusable`, tabIndex -1), so
 * keyboard movement between rows stays as on the TV; a keyboard opens the same menu with the Menu key or Shift+F10
 * on the row (the e2e settings keyboard test walks the rows sideways). Screen readers still find it as a button.
 */
export function PrefMoreButton({ label, onOpen }: { label: string; onOpen: () => void }) {
  return (
    <button type="button" tabIndex={-1} className={styles.more} aria-label={label} aria-haspopup="menu" data-pref-more onClick={onOpen}>
      <MaterialIcon name="more_vert" size={20} />
    </button>
  )
}
