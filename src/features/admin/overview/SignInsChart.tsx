// "Sign-ins" (design D): one column per day, successful sign-ins in grey with the failed attempts in the error colour on top, the first and last date under it, and each day's numbers on hover, keyboard focus or a tap.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useDp } from '../../../theme/scale'
import styles from './Dash.module.css'
import { niceMax, type SignInDay } from './statsModel'
import { ChartTipBox } from './ChartTipBox'
import { useDayTip } from './useDayTip'
import { useElementWidth } from './useElementWidth'

export function SignInsChart({ days, ok, failed }: { days: readonly SignInDay[]; ok: number; failed: number }) {
  const { t, i18n } = useTranslation()
  const dp = useDp()
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const dateFmt = useMemo(() => new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric' }), [i18n.language])
  const max = niceMax(Math.max(1, ...days.map((d) => d.ok + d.failed)) * 1.1)
  const height = dp(160)
  const top = dp(4)
  const bottom = dp(24)
  const plotH = height - top - bottom
  const n = Math.max(1, days.length)
  const pitch = width / n
  const bar = Math.max(1, pitch - Math.min(dp(3), pitch * 0.3))
  const day = useDayTip(
    days.length,
    (i) => i * pitch + pitch / 2,
    (i) => top + plotH - ((((days[i]?.ok ?? 0) + (days[i]?.failed ?? 0)) / max) * plotH) - dp(4),
    Math.max(0, days.length - 1),
  )
  const longFmt = useMemo(() => new Intl.DateTimeFormat(i18n.language, { weekday: 'long', month: 'short', day: 'numeric' }), [i18n.language])
  const num = (v: number) => new Intl.NumberFormat(i18n.language).format(v)
  const first = days[0]
  const last = days[days.length - 1]
  const summary = first && last ? t('web_admin_overview_signins_summary', { p1: ok, p2: failed, p3: dateFmt.format(first.day), p4: dateFmt.format(last.day) }) : ''

  return (
    <div ref={ref} className={styles.chartBox}>
      {width > 0 && (
        <div className={styles.tipArea} tabIndex={0} role="group" aria-label={`${summary}. ${t('web_admin_overview_chart_keys')}`} {...day.handlers} data-admin-chart="sign-ins">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={styles.svg} aria-hidden="true">
          <line x1={0} x2={width} y1={top + plotH} y2={top + plotH} className={styles.gridLine} />
          {days.map((d, i) => {
            const x = i * pitch + (pitch - bar) / 2
            const hOk = (d.ok / max) * plotH
            const hBad = d.failed ? Math.max((d.failed / max) * plotH, dp(4)) : 0
            return (
              <g key={d.day}>
                {d.ok > 0 && (
                  <rect x={x} y={top + plotH - hOk} width={bar} height={hOk} rx={dp(1.5)} className={styles.okBar} />
                )}
                {d.failed > 0 && (
                  <rect x={x} y={top + plotH - hOk - hBad - (d.ok ? dp(2) : 0)} width={bar} height={hBad} rx={dp(1.5)} className={styles.badBar} />
                )}
              </g>
            )
          })}
          {first && (
            <text x={0} y={height - dp(4)} className={styles.axisText}>
              {dateFmt.format(first.day)}
            </text>
          )}
          {last && days.length > 1 && (
            <text x={width} y={height - dp(4)} textAnchor="end" className={styles.axisText}>
              {dateFmt.format(last.day)}
            </text>
          )}
          {day.tip != null && <rect x={day.tip.key * pitch} y={top} width={pitch} height={plotH} className={styles.guideBand} />}
        </svg>
        {day.tip != null && days[day.tip.key] && (
          <ChartTipBox x={day.tip.x} y={day.tip.y} width={width}>
            <span className={styles.tipStrong}>{longFmt.format(days[day.tip.key]!.day)}</span>
            {' · '}
            {t('web_admin_overview_tip_signins', { count: days[day.tip.key]!.ok, p1: num(days[day.tip.key]!.ok) })}
            {days[day.tip.key]!.failed > 0 && (
              <span className={styles.tipBad}>
                {' · '}
                {t('web_admin_overview_tip_failed', { count: days[day.tip.key]!.failed, p1: num(days[day.tip.key]!.failed) })}
              </span>
            )}
          </ChartTipBox>
        )}
        </div>
      )}
    </div>
  )
}
