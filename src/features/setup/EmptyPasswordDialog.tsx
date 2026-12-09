// The warning before an empty password is accepted (boards SU-Password-Empty, FP-Empty): our own dialog, never the browser's confirm(); "Choose a password" is the default.
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../../ui'
import { CalButton } from '../calendar/CalButton'
import styles from './EmptyPasswordDialog.module.css'
import { SignInIcon } from './SignInIcon'

export type EmptyPasswordDialogProps = {
  name: string
  onChoose: () => void
  onContinue: () => void
}

const isolate = (s: string) => `⁨${s}⁩`

export function EmptyPasswordDialog({ name, onChoose, onContinue }: EmptyPasswordDialogProps) {
  const { t } = useTranslation()
  const choose = useRef<HTMLButtonElement>(null)
  return (
    <Dialog open variant="basic" label={t('web_signup_nopw_title')} onClose={onChoose} initialFocus={() => choose.current} className={styles.dialog}>
      <div className={styles.body} data-empty-password>
        <SignInIcon name="warn" size={30} strokeWidth={1.8} className={styles.icon} />
        <h2 className={styles.title}>{t('web_signup_nopw_title')}</h2>
        <p className={styles.text}>{t('web_signup_nopw_body', { name: isolate(name) })}</p>
        <div className={styles.actions}>
          <CalButton ref={choose} variant="filled" size={48} fullWidth onClick={onChoose}>
            {t('web_signup_nopw_choose')}
          </CalButton>
          <CalButton size={48} fullWidth className={styles.risky} onClick={onContinue} data-empty-continue>
            {t('web_signup_nopw_continue')}
          </CalButton>
        </div>
      </div>
    </Dialog>
  )
}
