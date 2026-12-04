// The flow of cards on an admin page: CSS columns, 520px wide at least and 3 at most, so cards use the width of big monitors.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import styles from './CardFlow.module.css'

export type CardFlowProps = {
  className?: string
  children?: ReactNode
}

/** Children are `Card`s; a `wide` card spans all columns. */
export function CardFlow({ className, children }: CardFlowProps) {
  return <div className={clsx(styles.flow, className)}>{children}</div>
}
