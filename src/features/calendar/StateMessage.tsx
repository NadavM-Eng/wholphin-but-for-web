// A calendar state message, start-aligned under the header: a 28px icon, a heading, one line in the secondary colour, and its buttons.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { CalIcon, type CalIconName } from './CalIcon'
import cal from './calendar.module.css'
import styles from './StateMessage.module.css'

export type StateMessageProps = {
  icon: CalIconName
  /** The error icon is in --c-error. */
  tone?: 'default' | 'error'
  title: string
  body?: string
  children?: ReactNode
  /** Marker: data-calendar-state. */
  state: string
}

export function StateMessage({ icon, tone, title, body, children, state }: StateMessageProps) {
  return (
    <div className={styles.message} data-calendar-state={state} role={tone === 'error' ? 'alert' : 'status'}>
      <span className={clsx(styles.icon, tone === 'error' && styles.error)}>
        <CalIcon name={icon} size={28} strokeWidth={1.8} />
      </span>
      <h2 className={styles.title}>{title}</h2>
      {body && <p className={clsx(cal.secondary, styles.body)}>{body}</p>}
      {children && <div className={styles.buttons}>{children}</div>}
    </div>
  )
}
