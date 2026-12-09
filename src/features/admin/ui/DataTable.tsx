// The admin panel's table, used like a spreadsheet: one header row that stays in view, click a header to sort (again to reverse), drag a header's edge to resize, drag a header to move it, a Columns menu to show, hide and order columns; each person's choices are saved per table in this browser. On a phone each row becomes a card: the first column as its title, the others as label and value lines, the row's actions in a ⋮ menu.
import clsx from 'clsx'
import { useMemo, useRef, useState, type HTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { dp, dpCss } from '../../../theme/scale'
import { moveColumn, nextSort, resolveColumns, setWidth, sortRows, type ColumnShape, type SortValue, type TablePrefs, type TableSort } from './dataTableModel'
import styles from './DataTable.module.css'
import { RowMenu, type RowMenuItem } from './RowMenu'
import { useTablePrefs } from './tablePrefsStore'

export interface TableColumn<R> extends ColumnShape {
  /** Shown in the header and the Columns menu, already translated. */
  header: string
  cell: (row: R) => ReactNode
  /** The value the column sorts by; without it the column does not sort. */
  sortValue?: (row: R) => SortValue
  /** The first click sorts descending (dates, sizes) instead of ascending (names). */
  firstDesc?: boolean
  align?: 'start' | 'end'
  className?: string
}

export interface DataTableState<R> {
  id: string
  label: string
  columns: readonly TableColumn<R>[]
  prefs: TablePrefs
  setPrefs: (next: TablePrefs) => void
  reset: () => void
  sort: TableSort
  /** The column the rows sort by. */
  sortColumn: TableColumn<R> | undefined
  lang: string
}

/** A table's columns with the signed-in person's saved choices; `defaultSort` until they click a header. */
export function useDataTable<R>(id: string, label: string, columns: readonly TableColumn<R>[], defaultSort: TableSort): DataTableState<R> {
  const { i18n } = useTranslation()
  const [prefs, setPrefs, reset] = useTablePrefs(id)
  const sort = prefs.sort && columns.some((c) => c.id === prefs.sort?.id && c.sortValue) ? prefs.sort : defaultSort
  const sortColumn = columns.find((c) => c.id === sort.id)
  return {
    id,
    label,
    columns,
    prefs,
    setPrefs,
    reset,
    sort,
    sortColumn,
    lang: i18n.language,
  }
}

/** The rows in the chosen order (sort before paging); recomputed only when the rows or the sort change. Pass memoised columns. */
export function useSortedRows<R>(table: DataTableState<R>, rows: readonly R[]): R[] {
  const { sortColumn, lang } = table
  const desc = table.sort.desc
  return useMemo(() => sortRows(rows, sortColumn?.sortValue, desc, lang), [rows, sortColumn, desc, lang])
}

export type DataTableProps<R> = {
  table: DataTableState<R>
  rows: readonly R[]
  rowKey: (row: R) => string
  /** Extra attributes for a row (data markers, a class). */
  rowProps?: (row: R) => HTMLAttributes<HTMLTableRowElement> & Record<`data-${string}`, string | boolean | undefined>
  className?: string
  /**
   * The row's actions as menu items, for the phone card's ⋮ (audit #21): with it, the fixed action columns give way
   * to the menu on a phone; without it, they show as the card's last line.
   */
  rowMenu?: (row: R) => { items: RowMenuItem[]; label: string }
}

/** Pixels a resize handle moves a column per arrow key. */
const KEY_STEP = 16
/**
 * Around a header's text: the cell's padding (2 × 10), the sort button's (2 × 10), the arrow and its gap (20), and 12
 * to spare for a face that runs wider than the measuring one (Hebrew, a variable font). Less cut "Version" to "Versi…"
 * (audit F02).
 */
const HEAD_EXTRA = 72

let measure: CanvasRenderingContext2D | null | undefined
const measured = new Map<string, number>()

/** The width (dp) a header needs: its text in the header face (16/22, medium) plus what surrounds it. */
export function headerWidth(text: string): number {
  if (!text) return 0
  let w = measured.get(text)
  if (w == null) {
    if (measure === undefined) measure = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
    if (measure) {
      measure.font = '500 16px Roboto, system-ui, sans-serif'
      w = measure.measureText(text).width
    } else w = text.length * 9
    measured.set(text, w)
  }
  return Math.ceil(w + HEAD_EXTRA)
}

export function DataTable<R>({ table, rows, rowKey, rowProps, className, rowMenu }: DataTableProps<R>) {
  const { t } = useTranslation()
  const resolved = resolveColumns(table.columns, table.prefs).filter((r) => r.visible)
  // the free space (a filler column) goes between the columns a person arranges and the fixed ones (row actions) at the end
  const movable = resolved.filter((r) => !r.column.fixed)
  const fixed = resolved.filter((r) => r.column.fixed)
  const [live, setLive] = useState<{ id: string; width: number } | null>(null)
  const [dropOn, setDropOn] = useState<string | null>(null)
  const dragging = useRef<string | null>(null)
  const resizing = useRef(false)
  const widthOf = (id: string, w: number) => {
    if (live?.id === id) return live.width
    // each header gets at least its own text's width until the person sets a width themselves
    const col = table.columns.find((c) => c.id === id)
    return table.prefs.widths?.[id] != null || !col ? w : Math.max(w, headerWidth(col.header))
  }
  const total = resolved.reduce((s, r) => s + widthOf(r.column.id, r.width), 0)

  const startResize = (e: PointerEvent<HTMLSpanElement>, col: TableColumn<R>, width: number) => {
    e.preventDefault()
    e.stopPropagation()
    resizing.current = true
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const rtl = getComputedStyle(el).direction === 'rtl'
    const startX = e.clientX
    let w = width
    const move = (ev: globalThis.PointerEvent) => {
      w = width + ((ev.clientX - startX) * (rtl ? -1 : 1)) / dp(1)
      setLive({ id: col.id, width: Math.max(col.minWidth ?? 56, w) })
    }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      resizing.current = false
      setLive(null)
      table.setPrefs(setWidth(table.columns, table.prefs, col.id, w))
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }

  const keyResize = (e: KeyboardEvent<HTMLSpanElement>, col: TableColumn<R>, width: number) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    e.stopPropagation()
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
    const wider = (e.key === 'ArrowRight') !== rtl
    table.setPrefs(setWidth(table.columns, table.prefs, col.id, width + (wider ? KEY_STEP : -KEY_STEP)))
  }

  return (
    <div className={clsx(styles.wrap, className)} role="region" aria-label={table.label} tabIndex={0} data-admin-table={table.id}>
      <table className={styles.table} style={{ inlineSize: `max(100%, ${dpCss(total)})` }}>
        <colgroup>
          {movable.map((r) => (
            <col key={r.column.id} style={{ inlineSize: dpCss(widthOf(r.column.id, r.width)) }} />
          ))}
          <col />
          {fixed.map((r) => (
            <col key={r.column.id} style={{ inlineSize: dpCss(r.width) }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {[...movable, null, ...fixed].map((entry) => {
              if (!entry) return <th key="filler" className={styles.filler} aria-hidden="true" />
              const { column: c, width } = entry
              const sorted = table.sort.id === c.id
              return (
                <th
                  key={c.id}
                  scope="col"
                  aria-sort={c.sortValue ? (sorted ? (table.sort.desc ? 'descending' : 'ascending') : 'none') : undefined}
                  className={clsx(styles.th, c.align === 'end' && styles.end, dropOn === c.id && styles.dropOn)}
                  draggable={!c.fixed}
                  onDragStart={(e) => {
                    if (resizing.current || c.fixed) return e.preventDefault()
                    dragging.current = c.id
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', c.header)
                  }}
                  onDragOver={(e) => {
                    if (!dragging.current || c.fixed || dragging.current === c.id) return
                    e.preventDefault()
                    setDropOn(c.id)
                  }}
                  onDragLeave={() => setDropOn((d) => (d === c.id ? null : d))}
                  onDrop={(e) => {
                    e.preventDefault()
                    if (dragging.current && dragging.current !== c.id) table.setPrefs(moveColumn(table.columns, table.prefs, dragging.current, c.id))
                    dragging.current = null
                    setDropOn(null)
                  }}
                  onDragEnd={() => {
                    dragging.current = null
                    setDropOn(null)
                  }}
                  data-admin-col={c.id}
                >
                  {c.sortValue ? (
                    <button type="button" className={styles.sort} data-tip={c.header} data-tip-when="overflow" onClick={() => table.setPrefs({ ...table.prefs, sort: nextSort(table.sort, c.id, !!c.firstDesc) })} data-focusable>
                      <span className={styles.headText}>
                        {c.header}
                      </span>
                      <svg className={clsx(styles.arrow, sorted && styles.arrowOn)} viewBox="0 0 24 24" aria-hidden="true" data-desc={sorted && table.sort.desc ? '' : undefined}>
                        <path d="M12 19V5M6 11l6-6 6 6" />
                      </svg>
                    </button>
                  ) : (
                    <span className={styles.headText} data-tip={c.header || undefined} data-tip-when="overflow">
                      {c.header}
                    </span>
                  )}
                  {!c.fixed && (
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={t('web_admin_kit_resize', { p1: c.header })}
                      aria-valuenow={Math.round(widthOf(c.id, width))}
                      tabIndex={0}
                      className={styles.resizer}
                      onPointerDown={(e) => startResize(e, c, widthOf(c.id, width))}
                      onKeyDown={(e) => keyResize(e, c, widthOf(c.id, width))}
                      onClick={(e) => e.stopPropagation()}
                      data-admin-resize={c.id}
                    />
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} data-admin-row {...rowProps?.(row)}>
              {[...movable, null, ...fixed].map((entry, i) => {
                if (!entry) return <td key="filler" className={styles.filler} aria-hidden="true" />
                const content = entry.column.cell(row)
                return (
                  <td
                    key={entry.column.id}
                    className={clsx(styles.td, entry.column.align === 'end' && styles.end, entry.column.className)}
                    // the phone card: the first column is its title, the others get their header as a label
                    data-label={entry.column.header || undefined}
                    data-card={i === 0 ? 'title' : entry.column.fixed ? (rowMenu ? 'menu-replaced' : 'actions') : undefined}
                    // a card leaves out the lines a row has nothing for (a sign-in has no item)
                    data-empty={isEmptyCell(content) || undefined}
                  >
                    {content}
                  </td>
                )
              })}
              {rowMenu && <CardMenu menu={rowMenu(row)} />}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The phone card's ⋮ with the row's actions; not shown in the table itself. */
function CardMenu({ menu }: { menu: { items: RowMenuItem[]; label: string } }) {
  return (
    <td className={styles.cardMenu} data-card="menu">
      <RowMenu items={menu.items} label={menu.label} card />
    </td>
  )
}

/** A cell that shows nothing: no node, an empty string, or the dash the tables write for "none". */
export function isEmptyCell(node: ReactNode): boolean {
  return node == null || node === false || node === '' || node === '–' || node === '—' || (Array.isArray(node) && node.every(isEmptyCell))
}
