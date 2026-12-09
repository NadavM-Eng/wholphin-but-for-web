// The notice after a request: a green check, 'Requested "The Winter Ledger".' and Undo, at the bottom start (above an open phone sheet); it closes after 5 seconds.
import clsx from 'clsx'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { dp } from '../../theme/scale'
import { CalButton } from './CalButton'
import { CalIcon } from './CalIcon'
import cal from './calendar.module.css'
import styles from './RequestNotice.module.css'

export const NOTICE_MS = 5000

export type RequestNoticeProps = {
  title: string
  onUndo: () => void
  onDismiss: () => void
  /** An open bottom sheet (phones) the notice must not cover: it then sits 8 above the sheet's top. */
  above?: HTMLElement | null
}

/** Distance of the notice's bottom from the window's bottom so it clears `sheet`, kept 8 from the window's top. */
function liftOver(sheet: HTMLElement, notice: HTMLElement | null): number {
  const lift = window.innerHeight - sheet.getBoundingClientRect().top + dp(8)
  const room = window.innerHeight - (notice?.offsetHeight ?? 0) - dp(8)
  return Math.max(0, Math.min(lift, room))
}

export function RequestNotice({ title, onUndo, onDismiss, above }: RequestNoticeProps) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  // the lift measured for one sheet; it no longer applies once that sheet is gone
  const [lift, setLift] = useState<{ sheet: HTMLElement; bottom: number } | null>(null)
  const sheet = above?.closest<HTMLElement>('[role="dialog"]') ?? above ?? null
  const bottom = sheet && lift?.sheet === sheet ? lift.bottom : null
  // Spec "Notice on the phone": never over the sheet's buttons (sweep 2026-12-08 #9)
  useLayoutEffect(() => {
    if (!sheet) return
    const measure = () => setLift({ sheet, bottom: liftOver(sheet, box.current) })
    measure()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    ro?.observe(sheet)
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [sheet])
  useEffect(() => {
    const id = window.setTimeout(onDismiss, NOTICE_MS)
    return () => window.clearTimeout(id)
  }, [onDismiss, title])
  const [before, after] = t('web_calendar_requested_toast', { title: '\u0000' }).split('\u0000')
  return createPortal(
    <div ref={box} className={clsx(cal.cal, styles.notice)} role="status" data-calendar-notice style={bottom != null ? { bottom } : undefined}>
      <span className={styles.check}>
        <CalIcon name="check" size={18} strokeWidth={2.4} />
      </span>
      <span className={styles.text}>
        {before}
        <bdi>{title}</bdi>
        {after}
      </span>
      <CalButton size={32} onClick={onUndo} data-calendar-undo>
        {t('web_calendar_undo')}
      </CalButton>
    </div>,
    document.body,
  )
}
