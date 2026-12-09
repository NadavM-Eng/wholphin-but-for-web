// "When people watch" (design D): a weekday-by-hour grid of dots sized by the plays started in each hour, a legend that says what the smallest and largest dot mean, and the exact numbers (plays, and time watched when Playback Reporting knows it) on hover, keyboard focus or a tap.
import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDuration, roundMinutesMs } from '../../../lib/format'
import { useDp } from '../../../theme/scale'
import { ChartTipBox } from './ChartTipBox'
import styles from './Dash.module.css'
import { weekdayNames } from './dashModel'
import { useChartTip } from './useChartTip'
import { useElementWidth } from './useElementWidth'

/** Hours under the grid. */
const AXIS_HOURS = [0, 6, 12, 18]

/**
 * An hour on the axis as the app's clock writes times in this language: "6 AM" where the clock is 12-hour, "06:00"
 * where it is 24-hour (audit F05: a 24-hour axis beside a 12-hour clock).
 */
export function hourLabel(h: number, lang: string): string {
  const at = new Date(2000, 0, 1, h % 24, 0)
  const twelve = /h1[12]/.test(new Intl.DateTimeFormat(lang, { hour: 'numeric' }).resolvedOptions().hourCycle ?? '')
  return new Intl.DateTimeFormat(lang, twelve ? { hour: 'numeric' } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at)
}

type Cell = { r: number; h: number }
const keyOf = (c: Cell) => `${c.r}:${c.h}`

export function WatchChart({ hours, seconds }: { hours: readonly (readonly number[])[]; seconds: readonly (readonly number[])[] | null }) {
  const { t, i18n } = useTranslation()
  const dp = useDp()
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const days = useMemo(() => weekdayNames(i18n.language), [i18n.language])
  const longDays = useMemo(() => weekdayNames(i18n.language, 'long'), [i18n.language])
  const tips = useChartTip<string>()
  const [cursor, setCursor] = useState<Cell | null>(null)
  const num = (n: number) => new Intl.NumberFormat(i18n.language).format(n)
  const values = hours.flat()
  const max = Math.max(0, ...values)
  const min = Math.min(...values.filter((v) => v > 0), max)

  const left = dp(44)
  const rowH = dp(24)
  const top = dp(6)
  const axisH = dp(26)
  const height = top + 7 * rowH + axisH
  const cell = width > left ? (width - left) / 24 : 0
  const maxR = Math.min(dp(6.2), cell / 2)
  const radius = (v: number) => (v <= 0 || max <= 0 ? 0 : Math.max(dp(1.5), Math.sqrt(v / max) * maxR))
  const cx = (h: number) => left + h * cell + cell / 2
  const cy = (r: number) => top + r * rowH + rowH / 2
  const anchorY = (c: Cell) => cy(c.r) - Math.max(radius(hours[c.r]?.[c.h] ?? 0), dp(3))

  const cellAt = (x: number, y: number): Cell | null => {
    const h = Math.floor((x - left) / cell)
    const r = Math.floor((y - top) / rowH)
    return cell > 0 && h >= 0 && h < 24 && r >= 0 && r < 7 ? { r, h } : null
  }
  const local = (e: PointerEvent) => {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top }
  }
  const showCell = (c: Cell) => tips.show(keyOf(c), cx(c.h), anchorY(c))

  const onKey = (e: KeyboardEvent) => {
    const cur = cursor ?? peak(hours)
    const moves: Record<string, Cell> = {
      ArrowLeft: { r: cur.r, h: Math.max(0, cur.h - 1) },
      ArrowRight: { r: cur.r, h: Math.min(23, cur.h + 1) },
      ArrowUp: { r: Math.max(0, cur.r - 1), h: cur.h },
      ArrowDown: { r: Math.min(6, cur.r + 1), h: cur.h },
      Home: { r: cur.r, h: 0 },
      End: { r: cur.r, h: 23 },
    }
    const next = moves[e.key]
    if (next) {
      e.preventDefault()
      e.stopPropagation()
      setCursor(next)
      showCell(next)
    } else if (e.key === 'Escape' && tips.tip) {
      e.preventDefault()
      e.stopPropagation()
      tips.hide()
    }
  }

  const tipCell = tips.tip ? { r: Number(tips.tip.key.split(':')[0]), h: Number(tips.tip.key.split(':')[1]) } : null
  const plays = tipCell ? (hours[tipCell.r]?.[tipCell.h] ?? 0) : 0
  const secs = tipCell ? seconds?.[tipCell.r]?.[tipCell.h] : undefined

  return (
    <div ref={ref} className={styles.chartBox}>
      <p className={styles.chartCaption}>{t('web_admin_overview_when_caption')}</p>
      {width > 0 && (
        <div
          className={styles.tipArea}
          tabIndex={0}
          role="group"
          aria-label={`${t('web_admin_overview_when_caption')}. ${t('web_admin_overview_chart_keys')}`}
          onPointerMove={(e) => {
            const p = local(e)
            const c = cellAt(p.x, p.y)
            tips.pointer(e, c ? keyOf(c) : null, c ? cx(c.h) : 0, c ? anchorY(c) : 0)
          }}
          onPointerLeave={(e) => tips.pointer(e, null, 0, 0)}
          onPointerUp={(e) => {
            if (e.pointerType !== 'touch') return
            const p = local(e)
            const c = cellAt(p.x, p.y)
            if (c) tips.tap(keyOf(c), cx(c.h), anchorY(c))
          }}
          onFocus={(e) => {
            if (!e.currentTarget.matches(':focus-visible')) return
            const c = cursor ?? peak(hours)
            setCursor(c)
            showCell(c)
          }}
          onBlur={() => tips.hide()}
          onKeyDown={onKey}
          data-admin-chart="hours"
        >
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={styles.svg} aria-hidden="true">
            {days.map((name, r) => (
              <g key={name}>
                <text x={0} y={cy(r)} dy="0.35em" className={styles.axisText}>
                  {name}
                </text>
                {hours[r]?.map((v, h) => (v > 0 ? <circle key={h} cx={cx(h)} cy={cy(r)} r={radius(v)} className={styles.bubble} /> : null))}
              </g>
            ))}
            {tipCell && <circle cx={cx(tipCell.h)} cy={cy(tipCell.r)} r={Math.max(radius(plays), dp(3)) + dp(2.5)} className={styles.focusMark} />}
            {AXIS_HOURS.map((h) => (
              <text key={h} x={cx(h)} y={top + 7 * rowH + axisH - dp(6)} className={styles.axisText}>
                {hourLabel(h, i18n.language)}
              </text>
            ))}
          </svg>
          {tips.tip && tipCell && (
            <ChartTipBox x={tips.tip.x} y={tips.tip.y} width={width}>
              {/* the row already says the day (owner, 2026-12-05); a screen reader still hears it */}
              <span className={styles.srOnly}>{longDays[tipCell.r]} </span>
              <span className={styles.tipStrong}>{t('web_admin_overview_tip_hours', { p1: hourLabel(tipCell.h, i18n.language), p2: hourLabel(tipCell.h + 1, i18n.language) })}</span>
              {' · '}
              {t('web_admin_overview_tip_plays', { count: plays, p1: num(plays) })}
              {secs != null && secs > 0 && (
                <span className={styles.tipMuted}>
                  {' · '}
                  {t('web_admin_overview_tip_watched', { p1: formatDuration((k, o) => t(k, o ?? {}), roundMinutesMs(secs * 1000)) })}
                </span>
              )}
            </ChartTipBox>
          )}
        </div>
      )}
      {max > 0 && (
        <div className={styles.sizeLegend} role="note" aria-label={t('web_admin_overview_size_legend')} data-admin-size-legend>
          <span className={styles.sizeDot} style={{ inlineSize: radius(min) * 2, blockSize: radius(min) * 2 }} aria-hidden="true" />
          <span>{t('web_admin_overview_tip_plays', { count: min, p1: num(min) })}</span>
          <span aria-hidden="true">…</span>
          <span className={styles.sizeDot} style={{ inlineSize: maxR * 2, blockSize: maxR * 2 }} aria-hidden="true" />
          <span>{t('web_admin_overview_tip_plays', { count: max, p1: num(max) })}</span>
        </div>
      )}
    </div>
  )
}

/** The busiest cell, where keyboard reading starts. */
function peak(hours: readonly (readonly number[])[]): Cell {
  let best: Cell = { r: 0, h: 20 }
  let value = -1
  hours.forEach((row, r) =>
    row.forEach((v, h) => {
      if (v > value) {
        value = v
        best = { r, h }
      }
    }),
  )
  return best
}
