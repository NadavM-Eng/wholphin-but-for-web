// The admin panel's display choices (now: lines between rows, for more contrast), saved in this browser per server and user (localStorage); off until chosen.
import { useCallback } from 'react'
import { create } from 'zustand'
import { useSession } from '../../../api/session'
import { quickActionsKey } from './quickActionsStore'

const STORAGE_KEY = 'wholphin.admin.display.v1'

export interface AdminDisplay {
  /** Thin lines between the rows of every admin panel and list. */
  rowLines: boolean
}

export const DEFAULT_DISPLAY: AdminDisplay = { rowLines: false }

/** The saved map from its JSON text: only true/false values of known names are kept. */
export function parseSavedDisplay(raw: string | null): Record<string, AdminDisplay> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    const out: Record<string, AdminDisplay> = Object.create(null)
    for (const [key, value] of Object.entries(parsed)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue
      if (typeof value !== 'object' || value === null) continue
      const rowLines = (value as { rowLines?: unknown }).rowLines
      out[key] = { rowLines: rowLines === true }
    }
    return out
  } catch {
    return {}
  }
}

function load(): Record<string, AdminDisplay> {
  try {
    return parseSavedDisplay(localStorage.getItem(STORAGE_KEY))
  } catch {
    return {}
  }
}

export const useDisplayStore = create<{ byUser: Record<string, AdminDisplay> }>()(() => ({ byUser: load() }))

function setSaved(key: string, value: AdminDisplay): void {
  const byUser = { ...useDisplayStore.getState().byUser, [key]: value }
  useDisplayStore.setState({ byUser })
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(byUser))
  } catch {
    // private mode or full storage: the choice lasts until the page is closed
  }
}

/** The signed-in user's display choices and the function that changes one. */
export function useAdminDisplay(): [AdminDisplay, (patch: Partial<AdminDisplay>) => void] {
  const session = useSession()
  const key = session ? quickActionsKey(session.server.id, session.user.id) : ''
  const saved = useDisplayStore((s) => (key ? s.byUser[key] : undefined)) ?? DEFAULT_DISPLAY
  const change = useCallback(
    (patch: Partial<AdminDisplay>) => {
      if (!key) return
      setSaved(key, { ...(useDisplayStore.getState().byUser[key] ?? DEFAULT_DISPLAY), ...patch })
    },
    [key],
  )
  return [saved, change]
}
