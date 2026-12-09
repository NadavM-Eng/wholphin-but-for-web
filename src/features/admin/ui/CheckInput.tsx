// The admin checkbox (K-Controls: an 18px box, accent fill and tick when on, a dash when mixed) for rows that bring their own label, so the panel never shows the browser's own box beside ours (audit F13).
import clsx from 'clsx'
import { useEffect, useRef } from 'react'
import styles from './CheckList.module.css'

export type CheckInputProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Some but not all: the box shows a dash and reads as "mixed". */
  mixed?: boolean
  disabled?: boolean
  className?: string
  [key: `data-${string}`]: string | number | boolean | undefined
}

export function CheckInput({ checked, onChange, mixed = false, disabled, className, ...rest }: CheckInputProps) {
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (box.current) box.current.indeterminate = mixed
  }, [mixed])
  const data = Object.fromEntries(Object.entries(rest).filter(([k]) => k.startsWith('data-')))
  return (
    <span className={clsx(styles.alone, className)}>
      <input
        {...data}
        ref={box}
        type="checkbox"
        checked={checked && !mixed}
        aria-checked={mixed ? 'mixed' : checked}
        disabled={disabled}
        className={styles.box}
        onChange={(e) => onChange(e.target.checked)}
        data-focusable
      />
      <span className={styles.mark} aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
        <span className={styles.dash} />
      </span>
    </span>
  )
}
