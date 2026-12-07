// The loading state, shown only after 300 ms: the grid's hairlines with faint bars and a thin moving line along the top.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import styles from './LoadingGrid.module.css'

const BARS = [3, 2, 1, 2, 3, 1, 2, 2, 1, 2, 2, 1, 3, 2]

export function LoadingGrid() {
  const { t } = useTranslation()
  const [show, setShow] = useState(false)
  useEffect(() => {
    const id = window.setTimeout(() => setShow(true), 300)
    return () => window.clearTimeout(id)
  }, [])
  return (
    <div className={styles.loading} role="status" aria-busy aria-label={t('loading')} data-calendar-state="loading">
      {show && (
        <>
          <span className={styles.line} />
          <div className={styles.grid}>
            {BARS.map((n, i) => (
              <div key={i} className={styles.cell}>
                <span className={styles.num} />
                {Array.from({ length: n - 1 }, (_, j) => (
                  <span key={j} className={styles.bar} style={{ width: j ? '60%' : '80%' }} />
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
