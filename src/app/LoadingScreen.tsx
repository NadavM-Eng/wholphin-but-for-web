import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { giveUpStartup, retryStartup } from '../api/session'
import { useSessionStore } from '../stores/session'
import { TextButton } from '../ui/buttons/TextButton'
import styles from './LoadingScreen.module.css'

/** After this long the screen says it is the server that keeps it waiting, and offers Retry. */
export const SLOW_START_MS = 5_000

/**
 * Full-screen centred spinner (upstream LoadingPage / setup `Loading`). Web: during start-up, after a few seconds,
 * "Waiting for the server…" and Retry (a Jellyfin with a busy database answered after almost a minute, and the bare
 * spinner looked like Wholphin itself was down); when the server stays silent, a way to the user list too.
 */
export function LoadingScreen({ startup = false }: { startup?: boolean }) {
  const { t } = useTranslation()
  const stalled = useSessionStore((s) => s.startupStalled)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!startup) return
    const id = window.setTimeout(() => setSlow(true), SLOW_START_MS)
    return () => window.clearTimeout(id)
  }, [startup])
  const waiting = startup && (slow || stalled)
  return (
    <div className={styles.screen} role="progressbar" aria-label={t('loading')} aria-busy={!stalled}>
      <div className={styles.box}>
        {!stalled && <div className={styles.spinner} />}
        {waiting && (
          <>
            <p className={styles.text} role="status">
              {stalled ? t('web_server_not_answering') : t('web_waiting_for_server')}
            </p>
            <div className={styles.actions}>
              <TextButton onClick={() => retryStartup()}>{t('retry')}</TextButton>
              {stalled && <TextButton onClick={() => giveUpStartup()}>{t('web_choose_another_user')}</TextButton>}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
