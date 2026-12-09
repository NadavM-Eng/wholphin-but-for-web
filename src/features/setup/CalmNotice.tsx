// A calm notice on the sign-in page (board SI-Desktop-Soon): an icon, a title, a line and OK; Escape inside it closes it too. "Coming soon" and "Signed out" use it.
import { useEffect, useRef, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { CalButton } from '../calendar/CalButton'
import styles from './CalmNotice.module.css'
import { SignInIcon, type SignInIconName } from './SignInIcon'

export type CalmNoticeProps = {
  title: string
  body: string
  onClose: () => void
  icon?: SignInIconName
  /** Move focus to OK when it appears (it replaced the button that was pressed), and bring it into view. */
  takeFocus?: boolean
  [data: `data-${string}`]: string | boolean | undefined
}

export function CalmNotice({ title, body, onClose, icon = 'info', takeFocus = false, ...data }: CalmNoticeProps) {
  const { t } = useTranslation()
  const ok = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!takeFocus) return
    ok.current?.focus({ preventScroll: true })
    // on a phone it can sit below the fold: bring the whole notice into view, not only its OK (flow test F08)
    box.current?.scrollIntoView({ block: 'nearest' })
  }, [takeFocus])
  // flow test G05: Escape closes it, as it closes the page's other small layers
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    onClose()
  }
  return (
    <div ref={box} className={styles.notice} role="status" onKeyDown={onKeyDown} {...data}>
      <SignInIcon name={icon} size={22} className={styles.icon} />
      <div className={styles.text}>
        <p className={styles.title}>{title}</p>
        <p className={styles.body}>{body}</p>
      </div>
      <CalButton ref={ok} size={36} onClick={onClose}>
        {t('web_login_ok')}
      </CalButton>
    </div>
  )
}
