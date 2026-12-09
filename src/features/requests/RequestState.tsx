// A Request content state, start-aligned under the search field: a 28px icon, a heading, one line in the secondary colour and its buttons (nothing found, service error, no rights, no requests yet, connection expired).
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { CalIcon, type CalIconName } from '../calendar/CalIcon'
import styles from './RequestState.module.css'

export type RequestStateProps = {
  icon: CalIconName
  /** error: the icon in --c-error; link: in --c-primary; ok: green (access approved). */
  tone?: 'default' | 'error' | 'link' | 'ok'
  title: string
  body?: ReactNode
  children?: ReactNode
  /** Marker: data-request-state. */
  state: string
  /** A notice above the list (no rights) rather than the whole area. */
  inline?: boolean
}

export function RequestState({ icon, tone = 'default', title, body, children, state, inline }: RequestStateProps) {
  return (
    <div className={clsx(styles.message, inline && styles.inline)} data-request-state={state} role={tone === 'error' ? 'alert' : 'status'}>
      <span className={clsx(styles.icon, styles[tone])}>
        <CalIcon name={icon} size={28} strokeWidth={1.8} />
      </span>
      <h2 className={styles.title}>
        {title}
      </h2>
      {body && <p className={styles.body}>{body}</p>}
      {children && <div className={styles.buttons}>{children}</div>}
    </div>
  )
}
