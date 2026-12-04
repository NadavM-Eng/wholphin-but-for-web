// A wrapping row of chips: either options with one chosen value, or any chips given as children.
import type { ReactNode } from 'react'
import { Chip } from './Chip'
import styles from './ChipGroup.module.css'

export type ChipOption<T extends string> = { value: T; label: ReactNode }

export type ChipGroupProps<T extends string> = {
  /** Accessible name of the group. */
  label: string
  options?: readonly ChipOption<T>[]
  value?: T
  onChange?: (value: T) => void
  children?: ReactNode
}

export function ChipGroup<T extends string>({ label, options, value, onChange, children }: ChipGroupProps<T>) {
  return (
    <div role="group" aria-label={label} className={styles.group}>
      {options?.map((o) => (
        <Chip key={o.value} on={o.value === value} onClick={() => onChange?.(o.value)}>
          {o.label}
        </Chip>
      ))}
      {children}
    </div>
  )
}
