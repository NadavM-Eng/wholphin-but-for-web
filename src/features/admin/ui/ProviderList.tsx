// An ordered list of providers (metadata or image fetchers, subtitle downloaders...): a checkbox to use each, and up/down buttons for the order, as board P-Library draws them.
import styles from './ProviderList.module.css'

export type ProviderItem = { name: string; on: boolean }

export type ProviderListProps = {
  items: readonly ProviderItem[]
  /** The new order and states. */
  onChange: (items: ProviderItem[]) => void
  label: string
  /** "Move TMDb up" / "down", already translated with the name. */
  upLabel: (name: string) => string
  downLabel: (name: string) => string
}

export function ProviderList({ items, onChange, label, upLabel, downLabel }: ProviderListProps) {
  const move = (i: number, d: -1 | 1) => {
    const next = [...items]
    const [it] = next.splice(i, 1)
    if (!it) return
    next.splice(i + d, 0, it)
    onChange(next)
  }
  return (
    <ul className={styles.list} aria-label={label}>
      {items.map((it, i) => (
        <li key={it.name} className={styles.row} data-admin-provider={it.name} data-admin-row>
          <label className={styles.check}>
            <input type="checkbox" checked={it.on} onChange={(e) => onChange(items.map((x) => (x.name === it.name ? { ...x, on: e.target.checked } : x)))} data-focusable />
            <span dir="auto">{it.name}</span>
          </label>
          {items.length > 1 && (
            <span className={styles.moves}>
              <button type="button" className={styles.move} aria-label={upLabel(it.name)} disabled={i === 0} onClick={() => move(i, -1)} data-focusable>
                <Chevron up />
              </button>
              <button type="button" className={styles.move} aria-label={downLabel(it.name)} disabled={i === items.length - 1} onClick={() => move(i, 1)} data-focusable>
                <Chevron />
              </button>
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}


function Chevron({ up }: { up?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
    </svg>
  )
}
