// The user's chosen quick actions, saved in this browser per server and user (localStorage), with the pure parsing of what was saved.
import { useCallback } from 'react'
import { create } from 'zustand'
import { useSession } from '../../../api/session'

const STORAGE_KEY = 'wholphin.admin.quickActions.v1'

export const quickActionsKey = (serverId: string, userId: string): string => `${serverId}:${userId}`

/** The saved map from its JSON text: anything that is not an object of string lists is ignored. */
export function parseSavedQuickActions(raw: string | null): Record<string, string[]> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    // no prototype: a saved key such as "__proto__" must not reach Object.prototype
    const out: Record<string, string[]> = Object.create(null)
    for (const [key, value] of Object.entries(parsed)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue
      if (Array.isArray(value) && value.every((v) => typeof v === 'string')) out[key] = value as string[]
    }
    return out
  } catch {
    return {}
  }
}

function load(): Record<string, string[]> {
  try {
    return parseSavedQuickActions(localStorage.getItem(STORAGE_KEY))
  } catch {
    return {}
  }
}

interface QuickActionsState {
  byUser: Record<string, string[]>
}

export const useQuickActionsStore = create<QuickActionsState>()(() => ({ byUser: load() }))

function setSaved(key: string, ids: string[]): void {
  const byUser = { ...useQuickActionsStore.getState().byUser, [key]: ids }
  useQuickActionsStore.setState({ byUser })
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(byUser))
  } catch {
    // private mode or full storage: the choice then lasts until the page is closed
  }
}

/** The saved ids of the signed-in user (undefined: nothing chosen yet) and the function that saves a new choice. */
export function useSavedQuickActions(): [string[] | undefined, (ids: string[]) => void] {
  const session = useSession()
  const key = session ? quickActionsKey(session.server.id, session.user.id) : ''
  const saved = useQuickActionsStore((s) => (key ? s.byUser[key] : undefined))
  const save = useCallback((ids: string[]) => key && setSaved(key, ids), [key])
  return [saved, save]
}
