// A caption above one input of the editor.
import type { ReactNode } from 'react'
import styles from './ItemEdit.module.css'

export function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? `${styles.field} ${styles.wide}` : styles.field}>
      <span className={styles.label}>{label}</span>
      {children}
    </div>
  )
}
