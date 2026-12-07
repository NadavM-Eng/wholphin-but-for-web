// Our own range picker for "Custom range…" (board S-Overview-Users): two months side by side, a click for the start and one for the end, the days between lit, days after today and before what the server keeps greyed out, the length and the limit in the footer, Cancel and Apply. Arrow keys move by day and week, Enter picks, Escape closes.
import clsx from 'clsx'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { menuPositionBelow } from '../../../ui/lib/menuPosition'
import { useCloseOnBack } from '../../../ui/lib/useCloseOnBack'
import { addDays, localDay } from '../overview/statsModel'
import { AdminButton } from './AdminButton'
import { addMonths, daysBetween, monthOf, monthWeeks } from './calendar'
import styles from './DateRangePicker.module.css'

export interface DateRangePickerProps {
  anchor: HTMLElement
  /** The range shown when it opens (local days). */
  from: number
  to: number
  /** The earliest day that can be chosen (what the server still keeps); null for no limit. */
  earliest: number | null
  /** Said in the footer: "the activity log keeps 30 days". */
  keepsDays: number | null
  now: number
  onApply: (from: number, to: number) => void
  onCancel: () => void
}

export function DateRangePicker({ anchor, from: from0, to: to0, earliest, keepsDays, now, onApply, onCancel }: DateRangePickerProps) {
  const { t, i18n } = useTranslation()
  const today = localDay(now)
  const [from, setFrom] = useState(from0)
  const [to, setTo] = useState<number | null>(to0)
  const [hover, setHover] = useState<number | null>(null)
  const [focus, setFocus] = useState(to0)
  const [month, setMonth] = useState(addMonths(to0, -1))
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  useCloseOnBack(true, onCancel)

  useLayoutEffect(() => {
    const p = panel.current
    if (p) setPos(menuPositionBelow(anchor, { width: p.offsetWidth, height: p.offsetHeight }))
  }, [anchor])
  useEffect(() => {
    if (pos) panel.current?.querySelector<HTMLElement>(`[data-day="${focus}"]`)?.focus({ preventScroll: true })
  }, [pos, focus])
  useEffect(() => {
    const outside = (e: PointerEvent) => !panel.current?.contains(e.target as Node) && !anchor.contains(e.target as Node) && onCancel()
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [anchor, onCancel])

  const blocked = (day: number) => day > today || (earliest != null && day < earliest)
  const pick = (day: number) => {
    if (blocked(day)) return
    if (to != null || day < from) {
      // a new start (or a day before the start: it becomes the start)
      setFrom(day)
      setTo(null)
    } else setTo(day)
    setFocus(day)
  }
  const end = to ?? hover ?? from
  const lo = Math.min(from, end)
  const hi = Math.max(from, end)
  const length = daysBetween(lo, hi)

  const moveFocus = (n: number) => {
    const next = addDays(focus, n)
    setFocus(next)
    if (monthOf(next) < month) setMonth(monthOf(next))
    else if (monthOf(next) > addMonths(month, 1)) setMonth(addMonths(monthOf(next), -1))
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (e.key in keys && (e.target as HTMLElement).dataset.day) {
      const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
      const n = keys[e.key]!
      moveFocus(rtl && Math.abs(n) === 1 ? -n : n)
    } else if (e.key === 'Escape') onCancel()
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  const monthName = new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric' })
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' })
  const dayName = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'full' })
  // a Monday to Sunday week for the headings (2024-01-01 was a Monday)
  const heads = Array.from({ length: 7 }, (_, i) => weekday.format(new Date(2024, 0, 1 + i)))

  const grid = (m: number) => (
    <div className={styles.month} key={m}>
      <div className={styles.monthName}>{monthName.format(new Date(m))}</div>
      <div className={styles.grid} role="grid" aria-label={monthName.format(new Date(m))}>
        <div role="row" className={styles.row}>
          {heads.map((h, i) => (
            <span key={i} role="columnheader" className={styles.head}>
              {h}
            </span>
          ))}
        </div>
        {monthWeeks(m).map((week, w) => (
          <div role="row" className={styles.row} key={w}>
            {week.map((day, i) =>
              day == null ? (
                <span key={i} role="gridcell" className={styles.pad} />
              ) : (
                <button
                  key={i}
                  type="button"
                  role="gridcell"
                  tabIndex={day === focus ? 0 : -1}
                  className={clsx(styles.day, day >= lo && day <= hi && styles.inRange, (day === lo || day === hi) && styles.edge, day === today && styles.today)}
                  aria-selected={day >= lo && day <= hi}
                  aria-disabled={blocked(day) || undefined}
                  aria-label={dayName.format(new Date(day))}
                  onClick={() => pick(day)}
                  onPointerEnter={() => to == null && !blocked(day) && setHover(day)}
                  data-day={day}
                >
                  {new Date(day).getDate()}
                </button>
              ),
            )}
          </div>
        ))}
      </div>
    </div>
  )

  return createPortal(
    <div
      ref={panel}
      role="dialog"
      aria-label={t('web_admin_kit_range_title')}
      className={styles.panel}
      style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}
      onKeyDown={onKey}
      data-admin-range-picker
    >
      <div className={styles.nav}>
        <button type="button" className={styles.navButton} aria-label={t('web_admin_kit_range_earlier')} onClick={() => setMonth(addMonths(month, -1))}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 6l-6 6 6 6" />
          </svg>
        </button>
        <button type="button" className={styles.navButton} aria-label={t('web_admin_kit_range_later')} disabled={addMonths(month, 1) >= monthOf(today)} onClick={() => setMonth(addMonths(month, 1))}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10 6l6 6-6 6" />
          </svg>
        </button>
      </div>
      <div className={styles.months}>
        {grid(month)}
        {grid(addMonths(month, 1))}
      </div>
      <div className={styles.foot}>
        <span className={styles.footText} role="status">
          {t('web_admin_kit_range_days', { count: length })}
          {keepsDays != null && ` · ${t('web_admin_kit_range_keeps', { count: keepsDays })}`}
        </span>
        <AdminButton kind="text" onClick={onCancel}>
          {t('web_admin_api_cancel')}
        </AdminButton>
        <AdminButton kind="primary" disabled={to == null} onClick={() => to != null && onApply(lo, hi)} data-admin-range-apply>
          {t('web_admin_kit_range_apply')}
        </AdminButton>
      </div>
    </div>,
    document.body,
  )
}
