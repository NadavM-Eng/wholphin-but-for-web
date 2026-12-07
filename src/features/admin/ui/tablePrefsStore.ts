// Each admin table's column choices (order, hidden, widths, sort), saved in this browser per server, user and table (localStorage), with the parsing of what was saved.
import { useCallback } from 'react'
import { create } from 'zustand'
import { useSession } from '../../../api/session'
import type { TablePrefs } from './dataTableModel'

const STORAGE_KEY = 'wholphin.admin.tables.v1'

const strings = (v: unknown): string[] | undefined => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : undefined)

/** One table's saved choices; anything malformed is dropped. */
export function parsePrefs(v: unknown): TablePrefs {
  if (typeof v !== 'object' || v === null) return {}
  const o = v as Record<string, unknown>
  const out: TablePrefs = {}
  const order = strings(o.order)
  const hidden = strings(o.hidden)
  const shown = strings(o.shown)
  if (order) out.order = order
  if (hidden) out.hidden = hidden
  if (shown) out.shown = shown
  if (typeof o.widths === 'object' && o.widths !== null) {
    const widths: Record<string, number> = Object.create(null)
    for (const [k, w] of Object.entries(o.widths)) if (typeof w === 'number' && Number.isFinite(w) && k !== '__proto__') widths[k] = w
    out.widths = widths
  }
  const sort = o.sort as { id?: unknown; desc?: unknown } | null | undefined
  if (sort && typeof sort.id === 'string' && typeof sort.desc === 'boolean') out.sort = { id: sort.id, desc: sort.desc }
  return out
}

type Saved = Record<string, Record<string, TablePrefs>>

export function parseSavedTables(raw: string | null): Saved {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    const out: Saved = Object.create(null)
    for (const [user, tables] of Object.entries(parsed)) {
      if (user === '__proto__' || typeof tables !== 'object' || tables === null) continue
      const t: Record<string, TablePrefs> = Object.create(null)
      for (const [id, p] of Object.entries(tables)) if (id !== '__proto__') t[id] = parsePrefs(p)
      out[user] = t
    }
    return out
  } catch {
    return {}
  }
}

function load(): Saved {
  try {
    return parseSavedTables(localStorage.getItem(STORAGE_KEY))
  } catch {
    return {}
  }
}

const useStore = create<{ saved: Saved }>()(() => ({ saved: load() }))

function save(user: string, table: string, prefs: TablePrefs | null) {
  const saved = { ...useStore.getState().saved }
  const mine = { ...saved[user] }
  if (prefs) mine[table] = prefs
  else delete mine[table]
  saved[user] = mine
  useStore.setState({ saved })
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved))
  } catch {
    // private mode or full storage: the choice lasts until the page is closed
  }
}

const EMPTY: TablePrefs = {}

/** The signed-in user's choices for one table, a setter, and a reset to the table's defaults. */
export function useTablePrefs(tableId: string): [TablePrefs, (next: TablePrefs) => void, () => void] {
  const session = useSession()
  const user = session ? `${session.server.id}:${session.user.id}` : ''
  const prefs = useStore((s) => (user ? s.saved[user]?.[tableId] : undefined)) ?? EMPTY
  const set = useCallback((next: TablePrefs) => user && save(user, tableId, next), [user, tableId])
  const reset = useCallback(() => user && save(user, tableId, null), [user, tableId])
  return [prefs, set, reset]
}
