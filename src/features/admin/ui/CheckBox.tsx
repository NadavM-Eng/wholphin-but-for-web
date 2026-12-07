// One checkbox in the admin look (K-Controls), with the "mixed" state (some chosen) that an "All …" box shows: the drawn box of CheckList over a real input.
import clsx from 'clsx'
import { useEffect, useRef, type ReactNode } from 'react'
import styles from './CheckList.module.css'

export function CheckBox({ checked, mixed = false, onChange, children, disabled, className, marker }: { checked: boolean; mixed?: boolean; onChange: (checked: boolean) => void; children: ReactNode; disabled?: boolean; className?: string; marker?: string }) {
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (box.current) box.current.indeterminate = mixed
  }, [mixed])
  return (
    <label className={clsx(styles.item, className)}>
      <input
        ref={box}
        type="checkbox"
        checked={checked && !mixed}
        aria-checked={mixed ? 'mixed' : checked}
        disabled={disabled}
        className={styles.box}
        onChange={(e) => onChange(e.target.checked)}
        data-focusable
        data-admin-check={marker}
      />
      <span className={styles.mark} aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
        <span className={styles.dash} />
      </span>
      <span className={styles.text}>{children}</span>
    </label>
  )
}
