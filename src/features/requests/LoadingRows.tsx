// The loading state of the Request content list: after 300 ms, three rows of faint blocks where the posters and titles will be.
import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import req from './requests.module.css'
import styles from './LoadingRows.module.css'

/** Nothing shows for quick answers (R-States: "Loading results (after 300 ms)"). */
export const LOADING_DELAY_MS = 300

export function LoadingRows() {
  const { t } = useTranslation()
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const id = window.setTimeout(() => setShown(true), LOADING_DELAY_MS)
    return () => window.clearTimeout(id)
  }, [])
  return (
    <div className={styles.rows} aria-busy="true" aria-label={t('loading')} data-request-state="loading">
      {shown &&
        [0, 1, 2].map((i) => (
          <div key={i} className={styles.row}>
            <span className={clsx(req.poster, styles.poster)} />
            <span className={styles.lines}>
              <span className={clsx(req.bar, styles.title)} />
              <span className={clsx(req.bar, styles.sub)} />
            </span>
          </div>
        ))}
    </div>
  )
}
