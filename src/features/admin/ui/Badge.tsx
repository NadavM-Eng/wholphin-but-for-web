// A small rounded mark (neutral, ok, warn, err, pri) for states such as "Needs restart" or "from server".
import type { ReactNode } from 'react'
import styles from './Badge.module.css'

export type BadgeTone = 'neutral' | 'ok' | 'warn' | 'err' | 'pri'

export type BadgeProps = {
  tone?: BadgeTone
  children: ReactNode
  className?: string
}

export function Badge({ tone = 'neutral', children, className }: BadgeProps) {
  const cls = [styles.badge, styles[tone], className].filter(Boolean).join(' ')
  return <span className={cls}>{children}</span>
}
