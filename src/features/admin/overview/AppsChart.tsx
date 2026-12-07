// "Plays by app" (design D): a donut of the four busiest apps and Other, the period's plays in its middle, a legend with each share, and each app's plays on hover (slice or legend row), keyboard focus or a tap.
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useDp } from '../../../theme/scale'
import { ChartTipBox } from './ChartTipBox'
import styles from './Dash.module.css'
import { ringSegment } from './dashModel'
import { OTHER_APPS, shortNumber, type Share } from './statsModel'
import { useElementWidth } from './useElementWidth'
import { useListTip } from './useListTip'

export function AppsChart({ apps, total }: { apps: readonly Share[]; total: number }) {
  const { t, i18n } = useTranslation()
  const dp = useDp()
  const size = dp(156)
  const r = size / 2
  const thickness = dp(24)
  const gap = apps.length > 1 ? 0.03 : 0
  const name = (s: Share) => (s.label === OTHER_APPS ? t('web_admin_overview_apps_other') : s.label)
  // start angle of each slice: the sum of the shares before it
  const starts = apps.map((_, i) => apps.slice(0, i).reduce((sum, x) => sum + (x.count / Math.max(1, total)) * Math.PI * 2, 0))
  const slices = apps.map((s, i) => {
    const sweep = (s.count / Math.max(1, total)) * Math.PI * 2
    const a0 = (starts[i] ?? 0) + gap / 2
    const a1 = Math.max(a0 + 0.001, (starts[i] ?? 0) + sweep - gap / 2)
    // a single app is a full ring: two halves, since one arc cannot close on itself
    const d =
      apps.length === 1
        ? ringSegment(r, r, r, thickness, 0, Math.PI) + ringSegment(r, r, r, thickness, Math.PI, Math.PI * 2 - 0.0001)
        : ringSegment(r, r, r, thickness, a0, a1)
    return { s, i, d }
  })
  const [boxRef, width] = useElementWidth<HTMLDivElement>()
  const rows = useRef<(HTMLLIElement | null)[]>([])
  const list = useListTip(
    apps.length,
    (_x, _y, target) => {
      const el = target instanceof Element ? target.closest('[data-app-index]') : null
      return el ? Number(el.getAttribute('data-app-index')) : null
    },
    (i) => {
      const row = rows.current[i]
      return row ? { x: row.offsetLeft + row.offsetWidth / 2, y: row.offsetTop } : { x: 0, y: 0 }
    },
  )
  const active = list.tip?.key ?? null
  const num = (n: number) => new Intl.NumberFormat(i18n.language).format(n)
  return (
    <div
      ref={boxRef}
      className={`${styles.donutBox} ${styles.tipArea}`}
      tabIndex={0}
      role="group"
      aria-label={`${t('web_admin_overview_by_app')}. ${t('web_admin_overview_chart_keys')}`}
      {...list.handlers}
      data-admin-chart="apps"
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={styles.donut} aria-hidden="true">
        {slices.map(({ s, i, d }) => (
          <path key={s.label} d={d} className={styles.slice} data-app={s.label === OTHER_APPS ? 'other' : String(i + 1)} data-app-index={i} data-active={active === i || undefined} />
        ))}
        <text x={r} y={r} dy="-0.1em" textAnchor="middle" className={styles.donutNumber}>
          {shortNumber(total, i18n.language)}
        </text>
        <text x={r} y={r} dy="1.25em" textAnchor="middle" className={styles.axisText}>
          {t('web_admin_overview_plays_word', { count: total })}
        </text>
      </svg>
      <ul className={styles.appLegend}>
        {apps.map((s, i) => (
          <li
            key={s.label}
            ref={(el) => {
              rows.current[i] = el
            }}
            className={styles.appRow}
            data-admin-row
            data-active={active === i || undefined}
            data-app-index={i}
            data-admin-app={s.label === OTHER_APPS ? 'other' : s.label}
          >
            <span className={styles.appSwatch} data-app={s.label === OTHER_APPS ? 'other' : String(i + 1)} aria-hidden="true" />
            <span className={styles.appName} dir="auto">
              {name(s)}
            </span>
            <span className={styles.appPercent}>{s.percent}%</span>
          </li>
        ))}
      </ul>
      {list.tip && apps[list.tip.key] && (
        <ChartTipBox x={list.tip.x} y={list.tip.y} width={width}>
          <span className={styles.tipStrong} dir="auto">
            {name(apps[list.tip.key]!)}
          </span>
          {' · '}
          {t('web_admin_overview_tip_plays', { count: apps[list.tip.key]!.count, p1: num(apps[list.tip.key]!.count) })}
          <span className={styles.tipMuted}>
            {' · '}
            {t('web_admin_overview_tip_share', { p1: apps[list.tip.key]!.percent })}
          </span>
        </ChartTipBox>
      )}
    </div>
  )
}
