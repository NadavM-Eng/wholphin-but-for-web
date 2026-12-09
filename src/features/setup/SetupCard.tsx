// The card every sign-up and reset state is drawn in (boards SU-States, AN-*): an icon in its colour, the title, the text, then the card's own fields and buttons.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import styles from './SetupCard.module.css'
import { SignInIcon, type SignInIconName } from './SignInIcon'

export type SetupCardProps = {
  icon?: SignInIconName
  /** primary (waiting), green (approved), muted (not approved, closed, expired), gold (a warning). */
  tone?: 'primary' | 'green' | 'muted' | 'gold'
  title: ReactNode
  body?: ReactNode
  children?: ReactNode
  /** The form card is wider than the state cards. */
  wide?: boolean
  'data-signup-view'?: string
}

export function SetupCard({ icon, tone = 'primary', title, body, children, wide, ...rest }: SetupCardProps) {
  return (
    <section className={clsx(styles.card, wide && styles.wide)} data-signup-view={rest['data-signup-view']}>
      {icon && <SignInIcon name={icon} size={32} strokeWidth={icon === 'check' ? 2.2 : 1.8} className={clsx(styles.icon, styles[tone])} />}
      <div className={styles.head}>
        <h1 className={styles.title}>{title}</h1>
        {body != null && <p className={styles.body}>{body}</p>}
      </div>
      {children}
    </section>
  )
}
