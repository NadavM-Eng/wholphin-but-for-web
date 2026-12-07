// Tests for the admin table's column choices and sorting.
import { describe, expect, it } from 'vitest'
import { moveColumn, nextSort, resolveColumns, setVisible, setWidth, sortRows, stepColumn } from './dataTableModel'

const COLS = [
  { id: 'date', width: 120 },
  { id: 'who', width: 160 },
  { id: 'ip', width: 140, hidden: true },
  { id: 'item', width: 300 },
  { id: 'actions', width: 120, fixed: true },
]
const ids = (p: Parameters<typeof resolveColumns>[1]) =>
  resolveColumns(COLS, p)
    .filter((r) => r.visible)
    .map((r) => r.column.id)

describe('columns', () => {
  it('shows the defaults; hidden-by-default columns only when chosen; fixed columns stay at the end', () => {
    expect(ids({})).toEqual(['date', 'who', 'item', 'actions'])
    const p = setVisible(COLS, setVisible(COLS, {}, 'ip', true), 'who', false)
    expect(ids(p)).toEqual(['date', 'ip', 'item', 'actions'])
    expect(setVisible(COLS, {}, 'actions', false)).toEqual({})
  })
  it('never hides the last visible column', () => {
    let p = setVisible(COLS, {}, 'date', false)
    p = setVisible(COLS, p, 'who', false)
    p = setVisible(COLS, p, 'item', false)
    expect(ids(p)).toEqual(['item', 'actions'])
  })
  it('moves by dragging or by steps; a column the saved order lacks keeps its place', () => {
    const p = moveColumn(COLS, {}, 'item', 'date')
    expect(ids(p)).toEqual(['item', 'date', 'who', 'actions'])
    expect(ids(stepColumn(COLS, p, 'item', 1))).toEqual(['date', 'item', 'who', 'actions'])
    expect(ids({ order: ['who', 'date'] })).toEqual(['who', 'item', 'date', 'actions'])
  })
  it('keeps widths within bounds', () => {
    expect(resolveColumns(COLS, setWidth(COLS, {}, 'who', 10)).find((r) => r.column.id === 'who')?.width).toBe(56)
    expect(resolveColumns(COLS, setWidth(COLS, {}, 'who', 5000)).find((r) => r.column.id === 'who')?.width).toBe(900)
  })
})

describe('sorting', () => {
  it('turns a column around on a second click', () => {
    expect(nextSort(null, 'date', true)).toEqual({ id: 'date', desc: true })
    expect(nextSort({ id: 'date', desc: true }, 'date', true)).toEqual({ id: 'date', desc: false })
    expect(nextSort({ id: 'date', desc: true }, 'who', false)).toEqual({ id: 'who', desc: false })
  })
  it('sorts numbers and text, empty values last both ways, ties stable', () => {
    const rows = [{ n: 3, s: 'b' }, { n: null, s: '' }, { n: 10, s: 'a10' }, { n: 3, s: 'a2' }]
    expect(sortRows(rows, (r) => r.n, false).map((r) => r.s)).toEqual(['b', 'a2', 'a10', ''])
    expect(sortRows(rows, (r) => r.n, true).map((r) => r.s)).toEqual(['a10', 'b', 'a2', ''])
    expect(sortRows(rows, (r) => r.s, false).map((r) => r.s)).toEqual(['a2', 'a10', 'b', ''])
  })
})
