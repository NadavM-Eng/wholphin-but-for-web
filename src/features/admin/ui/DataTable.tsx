// A plain semantic table inside a sideways-scrolling wrapper; callers write the thead and tbody rows.
import type { ReactNode } from 'react'
import styles from './DataTable.module.css'

export type DataTableProps = {
  /** Accessible name of the table, already translated. */
  label: string
  /** The thead and tbody elements. Use `<th scope="col">` and `<td>`. */
  children: ReactNode
  className?: string
}

export function DataTable({ label, children, className }: DataTableProps) {
  return (
    <div className={[styles.wrap, className].filter(Boolean).join(' ')} tabIndex={0} role="region" aria-label={label}>
      <table className={styles.table}>{children}</table>
    </div>
  )
}
