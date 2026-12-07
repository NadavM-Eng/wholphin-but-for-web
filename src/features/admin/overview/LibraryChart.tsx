// "Plays by library" (design D): one bar per library, split into direct (accent) and transcoded (gold) when the source knows it; five rows, then "+N more libraries" to show the rest; each library's numbers on hover, keyboard focus or a tap.
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import styles from './Dash.module.css'
import { PanelNote } from '../ui/Panel'
import { ChartTipBox } from './ChartTipBox'
import { shortNumber, type LibraryBar } from './statsModel'
import { useElementWidth } from './useElementWidth'
import { useListTip } from './useListTip'

/** Rows shown before "+N more libraries". */
export const LIBRARY_ROWS = 5

export function LibraryChart({ rows, methodKnown }: { rows: readonly LibraryBar[]; methodKnown: boolean }) {
  const { t, i18n } = useTranslation()
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, LIBRARY_ROWS)
  const hidden = rows.length - LIBRARY_ROWS
  const max = Math.max(1, ...rows.map((r) => r.total))
  const [boxRef, width] = useElementWidth<HTMLDivElement>()
  const rowEls = useRef<(HTMLLIElement | null)[]>([])
  const list = useListTip(
    shown.length,
    (_x, _y, target) => {
      const el = target instanceof Element ? target.closest('[data-lib-index]') : null
      return el ? Number(el.getAttribute('data-lib-index')) : null
    },
    (i) => {
      const row = rowEls.current[i]
      return row ? { x: row.offsetLeft + row.offsetWidth / 2, y: row.offsetTop } : { x: 0, y: 0 }
    },
  )
  const num = (n: number) => new Intl.NumberFormat(i18n.language).format(n)
  const tipRow = list.tip ? shown[list.tip.key] : undefined
  return (
    <div className={styles.libChart}>
      {methodKnown && (
        <div className={styles.legend} aria-hidden="true">
          <span className={styles.legendItem}>
            <span className={styles.legendDot} data-tone="direct" />
            {t('web_admin_overview_direct')}
          </span>
          <span className={styles.legendItem}>
            <span className={styles.legendDot} data-tone="transcode" />
            {t('web_admin_overview_transcoded')}
          </span>
        </div>
      )}
      <div ref={boxRef} className={styles.tipArea} tabIndex={0} role="group" aria-label={`${t('web_admin_overview_by_library')}. ${t('web_admin_overview_chart_keys')}`} {...list.handlers}>
      <ul className={styles.libRows}>
        {shown.map((r, i) => {
          const tx = r.transcoded ?? 0
          const label =
            r.transcoded == null
              ? t('web_admin_overview_library_bar_plain', { p1: r.name, p2: r.total })
              : t('web_admin_overview_library_bar', { p1: r.name, p2: r.total, p3: tx })
          return (
            <li
              key={r.id}
              ref={(el) => {
                rowEls.current[i] = el
              }}
              className={styles.libRow}
              data-admin-row
              aria-label={label}
              data-active={list.tip?.key === i || undefined}
              data-lib-index={i}
              data-admin-library-bar={r.id}
            >
              <span className={styles.libName} dir="auto">
                {r.name}
              </span>
              <span className={styles.libTrack} aria-hidden="true">
                <span className={styles.libDirect} style={{ inlineSize: `${((r.total - tx) / max) * 100}%` }} />
                {tx > 0 && <span className={styles.libTranscode} style={{ inlineSize: `${(tx / max) * 100}%` }} />}
              </span>
              <span className={styles.libCount}>{shortNumber(r.total, i18n.language)}</span>
            </li>
          )
        })}
      </ul>
      {tipRow && list.tip && (
        <ChartTipBox x={list.tip.x} y={list.tip.y} width={width}>
          <span className={styles.tipStrong} dir="auto">
            {tipRow.name}
          </span>
          {' · '}
          {t('web_admin_overview_tip_plays', { count: tipRow.total, p1: num(tipRow.total) })}
          {tipRow.transcoded != null && (
            <span className={styles.tipMuted}>
              {' · '}
              {t('web_admin_overview_tip_direct', { p1: num(tipRow.total - tipRow.transcoded) })}
              {' · '}
              {t('web_admin_overview_tip_transcoded', { p1: num(tipRow.transcoded) })}
            </span>
          )}
        </ChartTipBox>
      )}
      </div>
      {hidden > 0 && (
        <button type="button" className={styles.moreLink} aria-expanded={all} onClick={() => setAll((a) => !a)} data-focusable data-admin-more="libraries">
          {all ? t('web_admin_overview_fewer') : t('web_admin_overview_more_libraries', { count: hidden })}
        </button>
      )}
      {!methodKnown && <PanelNote>{t('web_admin_overview_split_needs_plugin')}</PanelNote>}
    </div>
  )
}
