// The admin table's pure logic: a user's saved column choices (order, hidden, widths, sort) applied to a table's columns, moving and resizing columns, and sorting rows by a column (stable, empty values last).

/** What a table remembers for one person in one browser. Widths are in dp (1px of the design). */
export interface TablePrefs {
  order?: string[]
  hidden?: string[]
  /** Columns shown although hidden by default. */
  shown?: string[]
  widths?: Record<string, number>
  sort?: TableSort | null
}

export interface TableSort {
  id: string
  desc: boolean
}

export interface ColumnShape {
  id: string
  /** Default width in dp. */
  width: number
  minWidth?: number
  /** Hidden until chosen in the Columns menu. */
  hidden?: boolean
  /** Always shown, never moved (row actions). */
  fixed?: boolean
}

export const MIN_WIDTH = 56
export const MAX_WIDTH = 900

/** The columns in the saved order (new columns keep their place after their neighbours), with visibility and width. */
export function resolveColumns<C extends ColumnShape>(columns: readonly C[], prefs: TablePrefs): { column: C; visible: boolean; width: number }[] {
  const byId = new Map(columns.map((c) => [c.id, c]))
  const ordered: C[] = []
  for (const id of prefs.order ?? []) {
    const c = byId.get(id)
    if (c && !c.fixed && !ordered.includes(c)) ordered.push(c)
  }
  // a column the saved order does not know goes after the column before it in the table's own order
  columns.forEach((c, i) => {
    if (ordered.includes(c) || c.fixed) return
    const before = columns.slice(0, i).reverse().find((x) => ordered.includes(x))
    ordered.splice(before ? ordered.indexOf(before) + 1 : 0, 0, c)
  })
  // fixed columns stay where the table puts them, at the end
  for (const c of columns) if (c.fixed) ordered.push(c)
  return ordered.map((column) => ({
    column,
    visible: column.fixed || (column.hidden ? (prefs.shown ?? []).includes(column.id) : !(prefs.hidden ?? []).includes(column.id)),
    width: clampWidth(prefs.widths?.[column.id] ?? column.width, column.minWidth),
  }))
}

export const clampWidth = (w: number, min = MIN_WIDTH) => Math.round(Math.min(MAX_WIDTH, Math.max(min, w)))

/** Shows or hides one column; the last visible column cannot be hidden. */
export function setVisible(columns: readonly ColumnShape[], prefs: TablePrefs, id: string, visible: boolean): TablePrefs {
  const col = columns.find((c) => c.id === id)
  if (!col || col.fixed) return prefs
  const current = resolveColumns(columns, prefs)
  if (!visible && current.filter((r) => r.visible && !r.column.fixed).length <= 1) return prefs
  const without = (list: string[] | undefined) => (list ?? []).filter((x) => x !== id)
  if (col.hidden) return { ...prefs, shown: visible ? [...without(prefs.shown), id] : without(prefs.shown) }
  return { ...prefs, hidden: visible ? without(prefs.hidden) : [...without(prefs.hidden), id] }
}

/** Moves `id` to where `target` is (before it when coming from later, after it when coming from earlier). */
export function moveColumn(columns: readonly ColumnShape[], prefs: TablePrefs, id: string, target: string): TablePrefs {
  const order = resolveColumns(columns, prefs)
    .filter((r) => !r.column.fixed)
    .map((r) => r.column.id)
  const from = order.indexOf(id)
  const to = order.indexOf(target)
  if (from < 0 || to < 0 || from === to) return prefs
  order.splice(from, 1)
  order.splice(to, 0, id)
  return { ...prefs, order }
}

/** One step earlier (-1) or later (+1) among the movable columns. */
export function stepColumn(columns: readonly ColumnShape[], prefs: TablePrefs, id: string, step: -1 | 1): TablePrefs {
  const order = resolveColumns(columns, prefs)
    .filter((r) => !r.column.fixed)
    .map((r) => r.column.id)
  const i = order.indexOf(id)
  const j = i + step
  if (i < 0 || j < 0 || j >= order.length) return prefs
  return moveColumn(columns, prefs, id, order[j]!)
}

export function setWidth(columns: readonly ColumnShape[], prefs: TablePrefs, id: string, width: number): TablePrefs {
  const col = columns.find((c) => c.id === id)
  if (!col) return prefs
  return { ...prefs, widths: { ...prefs.widths, [id]: clampWidth(width, col.minWidth) } }
}

/** A click on a sortable header: that column in its first direction, again: reversed. */
export function nextSort(current: TableSort | null | undefined, id: string, firstDesc: boolean): TableSort {
  if (current?.id === id) return { id, desc: !current.desc }
  return { id, desc: firstDesc }
}

export type SortValue = string | number | null | undefined

/** Rows sorted by `value` (numbers as numbers, text by the locale's collation), empty values last either way, ties kept in their order. */
export function sortRows<R>(rows: readonly R[], value: ((row: R) => SortValue) | undefined, desc: boolean, locale?: string): R[] {
  if (!value) return [...rows]
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
  return rows
    .map((row, i) => ({ row, i, v: value(row) }))
    .sort((a, b) => {
      const ea = a.v == null || a.v === ''
      const eb = b.v == null || b.v === ''
      if (ea || eb) return ea === eb ? a.i - b.i : ea ? 1 : -1
      const c = typeof a.v === 'number' && typeof b.v === 'number' ? a.v - b.v : collator.compare(String(a.v), String(b.v))
      return (desc ? -c : c) || a.i - b.i
    })
    .map((x) => x.row)
}
