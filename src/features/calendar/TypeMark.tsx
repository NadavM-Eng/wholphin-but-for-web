// The small square in a release's type colour (8x8; 6x6 in the phone grid); hollow for unmonitored releases.
import clsx from 'clsx'
import styles from './TypeMark.module.css'
import type { EntryKind } from './types'

export type TypeMarkProps = {
  kind: EntryKind
  hollow?: boolean
  size?: 6 | 8
  className?: string
}

export function TypeMark({ kind, hollow, size = 8, className }: TypeMarkProps) {
  return <span aria-hidden className={clsx(styles.mark, size === 6 && styles.small, hollow && styles.hollow, className)} data-kind={kind} />
}
