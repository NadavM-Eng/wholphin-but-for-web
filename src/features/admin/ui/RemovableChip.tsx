// A chosen value shown as a chip with its own × (components sheet K-Tables "removable choice"): a filter that is on, or one entry of a short list such as access hours.
import styles from './RemovableChip.module.css'
import { LineIcon } from './LineIcon'

export function RemovableChip({ label, removeLabel, onRemove, marker }: { label: string; removeLabel: string; onRemove: () => void; marker?: string }) {
  return (
    <span className={styles.chip} data-admin-chip={marker ?? ''}>
      <span className={styles.text} dir="auto">
        {label}
      </span>
      <button type="button" className={styles.remove} aria-label={removeLabel} data-tip={removeLabel} onClick={onRemove} data-focusable data-admin-chip-remove>
        <LineIcon name="close" size={14} />
      </button>
    </span>
  )
}
