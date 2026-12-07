// The admin pages' notices (components sheet K-Popups): success, info, warning, error and working; newest on top, at most three; success and info close after 5 s (the timer pauses while hovered or focused), errors, working notices and anything with an action stay until closed.
import { create } from 'zustand'
import { ADMIN_NOTICE_MS } from './notice'

export type NoticeKind = 'ok' | 'info' | 'warn' | 'error' | 'working'

export interface NoticeAction {
  label: string
  run: () => void
}

export interface Notice {
  id: number
  kind: NoticeKind
  text: string
  action?: NoticeAction
  /** Closes by itself after this many ms; null stays until closed. */
  closeAfterMs: number | null
}

export const MAX_NOTICES = 3

interface NoticeState {
  list: Notice[]
}

export const useNotices = create<NoticeState>()(() => ({ list: [] }))

let nextId = 1

/** Which notices close by themselves (the sheet: success and info without an action). */
export function closesByItself(kind: NoticeKind, action?: NoticeAction): boolean {
  return (kind === 'ok' || kind === 'info') && !action
}

/** Adds a notice; returns its id (to close or replace it later). */
export function notice(text: string, opts: { kind?: NoticeKind; action?: NoticeAction; replace?: number } = {}): number {
  const kind = opts.kind ?? 'ok'
  const id = nextId++
  const item: Notice = { id, kind, text, action: opts.action, closeAfterMs: closesByItself(kind, opts.action) ? ADMIN_NOTICE_MS : null }
  useNotices.setState((s) => ({ list: addNotice(s.list, item, opts.replace) }))
  return id
}

/** Newest first, at most three: the oldest goes. A replaced notice gives way to the new one. */
export function addNotice(list: readonly Notice[], item: Notice, replace?: number): Notice[] {
  return [item, ...list.filter((n) => n.id !== replace)].slice(0, MAX_NOTICES)
}

export function closeNotice(id: number) {
  useNotices.setState((s) => ({ list: s.list.filter((n) => n.id !== id) }))
}
