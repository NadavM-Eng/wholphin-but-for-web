// The poster in the details: Jellyfin's own image when the server matched the title, else the outside image the plugin sent, else the title on a plain block.
import { useState } from 'react'
import { buildItemImageUrl } from '../../api/images'
import { useSession } from '../../api/session'
import { dp } from '../../theme/scale'
import { useCalendarUi } from './calendarUiContext'
import styles from './DetailsDialog.module.css'
import type { CalendarEntry } from './types'

export function DetailsPoster({ entry }: { entry: CalendarEntry }) {
  const session = useSession()
  const ui = useCalendarUi()
  const e = entry.event
  const width = Math.round(dp(ui.phone ? 88 : 150) * (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1))
  const sources = [
    e.itemId ? buildItemImageUrl(session?.api.basePath, e.itemId, 'Primary', { maxWidth: width }) : null,
    e.posterUrl || null,
  ].filter((s): s is string => !!s)
  const [failed, setFailed] = useState(0)
  const src = sources[failed]
  return (
    <div className={styles.poster} aria-hidden>
      {src ? (
        <img src={src} alt="" className={styles.image} onError={() => setFailed((n) => n + 1)} />
      ) : (
        <span dir="auto" className={styles.posterTitle}>
          {e.title}
        </span>
      )}
    </div>
  )
}
