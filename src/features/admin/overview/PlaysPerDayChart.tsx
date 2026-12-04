// "Plays per day" (design D): an area chart of the period's days, the axis rounded up from the busiest day, five dates under it, a dot on today, and each day's plays on hover, keyboard focus or a tap.
import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useDp } from '../../../theme/scale'
import styles from './Dash.module.css'
import { axisDays } from './dashModel'
import { niceMax, shortNumber, type DayCount } from './statsModel'
import { ChartTipBox } from './ChartTipBox'
import { useDayTip } from './useDayTip'
import { useElementWidth } from './useElementWidth'

export function PlaysPerDayChart({ days }: { days: readonly DayCount[] }) {
  const { t, i18n } = useTranslation()
  const dp = useDp()
  const gradient = useId().replace(/:/g, '')
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const lang = i18n.language
  const dateFmt = useMemo(() => new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric' }), [lang])
  const longFmt = useMemo(() => new Intl.DateTimeFormat(lang, { weekday: 'long', month: 'short', day: 'numeric' }), [lang])
  const peak = Math.max(0, ...days.map((d) => d.count))
  const max = niceMax(peak)
  const total = days.reduce((a, d) => a + d.count, 0)

  const height = dp(180)
  const top = dp(8)
  const bottom = dp(26)
  const left = dp(10) + dp(9) * shortNumber(max, lang).length
  const plotH = height - top - bottom
  const plotW = Math.max(0, width - left - dp(6))
  const n = days.length
  const x = (i: number) => left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW)
  const y = (v: number) => top + plotH - (v / max) * plotH
  const line = days.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d.count).toFixed(1)}`).join(' ')
  const day = useDayTip(n, x, (i) => y(days[i]?.count ?? 0), Math.max(0, n - 1))
  const first = days[0]
  const last = days[n - 1]
  const summary =
    first && last
      ? t('web_admin_overview_per_day_summary', { p1: shortNumber(total, lang), p2: dateFmt.format(first.day), p3: dateFmt.format(last.day), p4: shortNumber(peak, lang) })
      : ''

  return (
    <div ref={ref} className={styles.chartBox}>
      {width > 0 && n > 0 && (
        <div className={styles.tipArea} tabIndex={0} role="group" aria-label={`${summary}. ${t('web_admin_overview_chart_keys')}`} {...day.handlers} data-admin-chart="per-day">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={styles.svg} aria-hidden="true">
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className={styles.areaTop} />
              <stop offset="1" className={styles.areaBottom} />
            </linearGradient>
          </defs>
          {[0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1={left} x2={width} y1={y(v)} y2={y(v)} className={styles.gridLine} />
              <text x={0} y={y(v)} dy="0.35em" className={styles.axisText}>
                {shortNumber(v, lang)}
              </text>
            </g>
          ))}
          <path d={`${line} L${x(n - 1).toFixed(1)} ${top + plotH} L${x(0).toFixed(1)} ${top + plotH} Z`} fill={`url(#${gradient})`} />
          <path d={line} className={styles.areaLine} />
          {axisDays(n, Math.floor(plotW / dp(72))).map((i) => (
            <text
              key={i}
              x={x(i)}
              y={height - dp(4)}
              className={styles.axisText}
              textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}
            >
              {dateFmt.format(days[i]!.day)}
            </text>
          ))}
          {last && <circle cx={x(n - 1)} cy={y(last.count)} r={dp(4)} className={styles.lastDot} />}
          {day.tip != null && (
            <>
              <line x1={x(day.tip.key)} x2={x(day.tip.key)} y1={top} y2={top + plotH} className={styles.guide} />
              <circle cx={x(day.tip.key)} cy={y(days[day.tip.key]?.count ?? 0)} r={dp(5)} className={styles.focusMark} />
            </>
          )}
        </svg>
        {day.tip != null && days[day.tip.key] && (
          <ChartTipBox x={day.tip.x} y={day.tip.y} width={width}>
            <span className={styles.tipStrong}>{longFmt.format(days[day.tip.key]!.day)}</span>
            {' · '}
            {t('web_admin_overview_tip_plays', { count: days[day.tip.key]!.count, p1: new Intl.NumberFormat(lang).format(days[day.tip.key]!.count) })}
          </ChartTipBox>
        )}
        </div>
      )}
    </div>
  )
}
