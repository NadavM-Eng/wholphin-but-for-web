// The hover bubble of a calendar line: title, episode line, type with date and time, and "In your library"; never the source. Not interactive.
import clsx from 'clsx'
import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { dp } from '../../theme/scale'
import { CalIcon } from './CalIcon'
import cal from './calendar.module.css'
import { formatShortDate, formatTime } from './calendarFormat'
import { EpisodeLine } from './EpisodeLine'
import { typeLabel } from './entryText'
import styles from './HoverBubble.module.css'
import { TypeMark } from './TypeMark'
import type { CalendarEntry } from './types'

export type HoverBubbleProps = {
  entry: CalendarEntry
  anchor: HTMLElement
  locale: string
}

export function HoverBubble({ entry, anchor, locale }: HoverBubbleProps) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const el = box.current
    if (!el || !anchor.isConnected) return
    const r = anchor.getBoundingClientRect()
    const rtl = getComputedStyle(document.documentElement).direction === 'rtl'
    const w = el.offsetWidth
    const h = el.offsetHeight
    let left = rtl ? r.right - w : r.left
    let top = r.bottom + dp(6)
    if (top + h > window.innerHeight - 8) top = r.top - dp(6) - h
    left = Math.min(Math.max(8, left), window.innerWidth - w - 8)
    setPos({ left, top: Math.max(8, top) })
  }, [anchor, entry])

  const e = entry.event
  const isEpisode = entry.kind === 'episode' || entry.kind === 'anime'
  const meta = [typeLabel(t, entry.kind), formatShortDate(entry.at, locale)]
  return createPortal(
    <div
      ref={box}
      role="tooltip"
      data-calendar-bubble
      className={clsx(cal.cal, styles.bubble)}
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
    >
      <span dir="auto" className={clsx(cal.title, styles.title)}>
        {e.title}
      </span>
      {isEpisode && <EpisodeLine entry={entry} className={styles.line} />}
      <span className={styles.meta}>
        <TypeMark kind={entry.kind} />
        <span>
          {meta.join(' · ')}
          {!entry.allDay && entry.showTime && (
            <>
              {' · '}
              <bdi dir="ltr">{formatTime(entry.at, locale)}</bdi>
            </>
          )}
        </span>
      </span>
      {entry.available && (
        <span className={styles.library}>
          <CalIcon name="play" size={12} />
          {t('web_calendar_in_library')}
        </span>
      )}
    </div>,
    document.body,
  )
}
