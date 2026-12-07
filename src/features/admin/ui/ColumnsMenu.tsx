// The "Columns" button of an admin table and its pop-up: show or hide each column, move it earlier or later, and reset the table to its defaults.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { dp } from '../../../theme/scale'
import { useCloseOnBack } from '../../../ui/lib/useCloseOnBack'
import { AdminButton } from './AdminButton'
import styles from './DataTable.module.css'
import type { DataTableState } from './DataTable'
import { resolveColumns, setVisible, stepColumn } from './dataTableModel'

/** Kept between the pop-up and the window's edges (dp). */
const EDGE = 16

/**
 * Under its button with their end edges lined up (the right edge, the left one in right-to-left), never closer than
 * `edge` to the window's sides; as tall as the room below allows (it scrolls inside), or above the button when the
 * room below is under a third of the window.
 */
export function endAlignedBelow(
  anchor: { left: number; right: number; top: number; bottom: number },
  size: { width: number; height: number },
  vw: number,
  vh: number,
  rtl: boolean,
  edge: number,
): { left: number; top: number; maxHeight: number } {
  const ideal = rtl ? anchor.left : anchor.right - size.width
  const left = Math.max(edge, Math.min(ideal, vw - edge - size.width))
  const below = vh - anchor.bottom - 4 - edge
  if (below >= Math.min(size.height, vh / 3)) return { left, top: anchor.bottom + 4, maxHeight: below }
  const above = anchor.top - 4 - edge
  const height = Math.min(size.height, above)
  return { left, top: anchor.top - 4 - height, maxHeight: above }
}

export function ColumnsMenu<R>({ table }: { table: DataTableState<R> }) {
  const { t } = useTranslation()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null)
  const anchor = useRef<HTMLElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const cols = resolveColumns(table.columns, table.prefs).filter((r) => !r.column.fixed)
  const visibleCount = cols.filter((r) => r.visible).length

  const close = (refocus = true) => {
    setOpen(false)
    setPos(null)
    if (refocus) anchor.current?.focus()
  }
  useCloseOnBack(open, () => close())

  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const a = anchor.current
      const m = pop.current
      if (a && m) setPos(endAlignedBelow(a.getBoundingClientRect(), { width: m.offsetWidth, height: m.scrollHeight }, window.innerWidth, window.innerHeight, getComputedStyle(a).direction === 'rtl', dp(EDGE)))
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  useEffect(() => {
    if (open && pos) pop.current?.querySelector<HTMLElement>('input')?.focus({ preventScroll: true })
  }, [open, pos])

  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      const target = e.target as Node
      if (pop.current?.contains(target) || anchor.current?.contains(target)) return
      setOpen(false)
      setPos(null)
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [open])

  return (
    <>
      <AdminButton
        ref={anchor}
        kind="textMuted"
        onClick={() => (open ? close() : setOpen(true))}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-columns` : undefined}
        data-admin-columns={table.id}
      >
        <svg className={styles.menuIcon} viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3.5" y="4" width="17" height="16" rx="2" />
          <path d="M9.5 4v16M14.5 4v16" />
        </svg>
        {t('web_admin_kit_columns')}
      </AdminButton>
      {open &&
        createPortal(
          <div
            ref={pop}
            id={`${id}-columns`}
            role="dialog"
            aria-label={t('web_admin_kit_columns')}
            className={styles.menu}
            style={pos ? { left: pos.left, top: pos.top, maxBlockSize: pos.maxHeight } : { visibility: 'hidden', left: 0, top: 0 }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                close()
              }
            }}
            data-admin-columns-menu
          >
            <div className={styles.menuHead}>{t('web_admin_kit_columns_help')}</div>
            <ul className={styles.menuList}>
              {cols.map(({ column: c, visible }, i) => (
                <li key={c.id} className={styles.menuRow}>
                  <label className={styles.menuCheck}>
                    <input
                      type="checkbox"
                      checked={visible}
                      disabled={visible && visibleCount <= 1}
                      onChange={(e) => table.setPrefs(setVisible(table.columns, table.prefs, c.id, e.target.checked))}
                      data-focusable
                      data-admin-column-toggle={c.id}
                    />
                    <span>{c.header}</span>
                  </label>
                  <span className={styles.menuMoves}>
                    <button
                      type="button"
                      className={styles.move}
                      disabled={i === 0}
                      aria-label={t('web_admin_kit_move_earlier', { p1: c.header })}
                      onClick={() => table.setPrefs(stepColumn(table.columns, table.prefs, c.id, -1))}
                      data-focusable
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M6 15l6-6 6 6" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className={styles.move}
                      disabled={i === cols.length - 1}
                      aria-label={t('web_admin_kit_move_later', { p1: c.header })}
                      onClick={() => table.setPrefs(stepColumn(table.columns, table.prefs, c.id, 1))}
                      data-focusable
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M6 9l6 6 6-6" />
                      </svg>
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            <button type="button" className={styles.reset} onClick={table.reset} data-focusable data-admin-columns-reset>
              {t('web_admin_kit_columns_reset')}
            </button>
          </div>,
          document.body,
        )}
    </>
  )
}
