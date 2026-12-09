// Turns Jellyfin's live messages (watched and favourite marks, library changes, the user's own account) into the narrowest cache updates, so what is on screen changes in place without a reload.
import type { LibraryUpdateInfo, UserDto, UserItemDataDto } from '@jellyfin/sdk/lib/generated-client/models'
import type { Query, QueryClient } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { subscribeLive } from '../../api/live/connection'
import { isUnstableContent } from '../../api/refreshOnReturn'
import { handleUnauthorized } from '../../api/session'
import { sameId } from '../../lib/ids'
import { useSessionStore } from '../../stores/session'
import { mapItemsDeep, patchItemInCaches, removeItemFromCaches, withUserData, type ItemDep } from './itemCache'

export interface LiveMessage {
  MessageType?: string
  Data?: unknown
}

/** Watched/favourite changes come in small bursts (a season marked watched): one refresh this long after the first. */
export const USER_DATA_QUIET_MS = 1000
/** Library changes: the server already batches them (every few seconds during a scan); one refresh this long after the first. */
export const LIBRARY_QUIET_MS = 3000
/** And refresh lists at most this often while a scan keeps sending them. */
export const LIBRARY_MIN_GAP_MS = 20_000
/** More updated items than this in one batch (a scan): refresh the lists on screen instead of hunting each id. */
export const MAX_UPDATED_IDS = 300

/** First key parts (after server and user) whose lists show library items, so a library change can alter them. */
const LIST_KINDS = new Set(['home', 'browse', 'userViews', 'libraries', 'recordingFolders', 'series', 'music', 'photos', 'detail', 'item', 'livetv'])
/** Parts of those that hold settings or lookups, not items. */
const NOT_LISTS = new Set(['settings', 'serverPlugin', 'searchFor', 'searchForSuggestions', 'filterValues', 'dvr', 'channels', 'programs', 'program', 'lyrics', 'editablePlaylists', 'playlistCanEdit'])

const USER_DATA_FIELDS = ['Played', 'PlayCount', 'UnplayedItemCount', 'PlaybackPositionTicks', 'PlayedPercentage', 'LastPlayedDate', 'IsFavorite', 'Likes'] as const

/**
 * The socket sends every field of the user data; a cached item often leaves out the empty ones (no date, 0 %), and
 * dates may come with a different number of digits. Only a real difference counts as a change.
 */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  const empty = (v: unknown) => v == null || v === 0 || v === false
  if (empty(a) && empty(b)) return true
  if (typeof a === 'string' && typeof b === 'string') {
    const ta = Date.parse(a)
    const tb = Date.parse(b)
    return !Number.isNaN(ta) && ta === tb
  }
  return false
}

function isCurrentUser(q: Query): boolean {
  const cur = useSessionStore.getState().current
  return !!cur && q.queryKey[0] === cur.server.id && q.queryKey[1] === cur.user.id
}

function isItemList(q: Query): boolean {
  const k = q.queryKey
  if (typeof k[2] !== 'string' || !LIST_KINDS.has(k[2])) return false
  if (typeof k[3] === 'string' && NOT_LISTS.has(k[3])) return false
  return !isUnstableContent(q)
}

/** Ids of every item in `data` that is in `ids` (the same deep walk the item patches use). */
function itemsIn(data: unknown, ids: ReadonlySet<string>, found: Set<string>): void {
  for (const id of ids) {
    if (found.has(id)) continue
    mapItemsDeep(data, id, (item) => {
      found.add(id)
      return item
    })
  }
}

// ---- background refreshes that do not show the Home "refreshing" spinner ----

let quiet = 0
const quietListeners = new Set<() => void>()
const setQuiet = (delta: number) => {
  quiet += delta
  for (const l of quietListeners) l()
}

/** True while a live update is reading lists again: Home keeps its refresh spinner for refreshes the person asked for. */
export function useQuietRefreshing(): boolean {
  return useSyncExternalStore(
    (l) => {
      quietListeners.add(l)
      return () => quietListeners.delete(l)
    },
    () => quiet > 0,
  )
}

export interface LiveUpdatesEnv {
  /** Hidden tab: queries are only marked stale; the refresh on return reads them when the person comes back. */
  hidden: () => boolean
  setTimeout: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>
  clearTimeout: (t: ReturnType<typeof setTimeout>) => void
  now: () => number
  /** The server deleted the signed-in user. */
  onUserDeleted: () => void
}

export interface LiveUpdates {
  handle: (message: LiveMessage) => void
  /** The socket came back after a drop: what changed meanwhile was not pushed, so lists on screen are read again. */
  reconnected: () => void
  /** Runs what is waiting now (tests). */
  flush: () => void
  /** Drops what is waiting (user change). */
  reset: () => void
}

function browserEnv(onUserDeleted: () => void): LiveUpdatesEnv {
  return {
    hidden: () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
    now: () => Date.now(),
    onUserDeleted,
  }
}

export function createLiveUpdates(qc: QueryClient, env: Partial<LiveUpdatesEnv> & Pick<LiveUpdatesEnv, 'onUserDeleted'>): LiveUpdates {
  const e: LiveUpdatesEnv = { ...browserEnv(env.onUserDeleted), ...env }
  const deps = new Set<ItemDep>()
  const updated = new Set<string>()
  let lists = false
  let userTimer: ReturnType<typeof setTimeout> | null = null
  let libraryTimer: ReturnType<typeof setTimeout> | null = null
  let lastLibraryFlush = -Infinity

  const invalidate = (predicate: (q: Query) => boolean) => {
    const hidden = e.hidden()
    const matched = qc.getQueryCache().findAll({ predicate: (q) => isCurrentUser(q) && predicate(q) })
    if (!matched.length) return
    const set = new Set(matched)
    void qc.invalidateQueries({ predicate: (q) => set.has(q), refetchType: 'none' })
    if (hidden) return
    setQuiet(1)
    void qc
      .refetchQueries({ predicate: (q) => set.has(q), type: 'active' }, { cancelRefetch: false })
      .catch(() => {})
      .finally(() => setQuiet(-1))
  }

  const flushUserData = () => {
    if (userTimer) e.clearTimeout(userTimer)
    userTimer = null
    if (!deps.size) return
    const wanted = [...deps]
    deps.clear()
    invalidate((q) => {
      const tags = q.meta?.itemDeps
      return Array.isArray(tags) && tags.some((d) => wanted.includes(d as ItemDep)) && !isUnstableContent(q)
    })
  }

  const flushLibrary = () => {
    if (libraryTimer) e.clearTimeout(libraryTimer)
    libraryTimer = null
    if (!lists && !updated.size) return
    lastLibraryFlush = e.now()
    if (lists || updated.size > MAX_UPDATED_IDS) {
      lists = false
      updated.clear()
      invalidate(isItemList)
      return
    }
    const ids = new Set(updated)
    updated.clear()
    invalidate((q) => {
      if (!isItemList(q)) return false
      if (q.queryKey.some((part) => typeof part === 'string' && [...ids].some((id) => sameId(part, id)))) return true
      if (q.state.data === undefined) return false
      const found = new Set<string>()
      itemsIn(q.state.data, ids, found)
      return found.size > 0
    })
  }

  // A pending refresh is not pushed back by later messages: a steady stream still refreshes on time.
  const scheduleUserData = () => {
    if (!userTimer) userTimer = e.setTimeout(flushUserData, USER_DATA_QUIET_MS)
  }
  const scheduleLibrary = () => {
    if (libraryTimer) return
    const wait = Math.max(LIBRARY_QUIET_MS, lastLibraryFlush + LIBRARY_MIN_GAP_MS - e.now())
    libraryTimer = e.setTimeout(flushLibrary, wait)
  }

  const onUserData = (list: UserItemDataDto[]) => {
    for (const d of list) {
      const id = d.ItemId
      if (!id) continue
      const patch: Partial<UserItemDataDto> = { ...d }
      delete patch.ItemId
      delete patch.Key
      let found = false
      let changed = false
      const changes = new Set<ItemDep>()
      const fn = (item: Parameters<typeof withUserData>[0]) => {
        found = true
        const before: Partial<UserItemDataDto> = item.UserData ?? {}
        const diff = USER_DATA_FIELDS.filter((f) => d[f] !== undefined && !sameValue(before[f], d[f]))
        if (!diff.length) return item
        changed = true
        if (diff.includes('IsFavorite') || diff.includes('Likes')) changes.add('favorite')
        if (diff.some((f) => f !== 'IsFavorite' && f !== 'Likes')) {
          changes.add('played')
          changes.add('nextUp')
        }
        return withUserData(item, patch)
      }
      // find first, then patch only where something differs: an echo of this tab's own change touches nothing
      for (const q of qc.getQueryCache().getAll()) {
        if (!isCurrentUser(q) || q.state.data === undefined) continue
        mapItemsDeep(q.state.data, id, fn)
      }
      if (changed) {
        patchItemInCaches(qc, id, (item) => withUserData(item, patch))
      }
      if (!found) {
        // not on any page we hold: lists that depend on watch state may now include it
        changes.add('played')
        changes.add('nextUp')
        if (d.IsFavorite) changes.add('favorite')
      }
      for (const c of changes) deps.add(c)
    }
    if (deps.size) scheduleUserData()
  }

  const onLibrary = (info: LibraryUpdateInfo) => {
    for (const id of info.ItemsRemoved ?? []) removeItemFromCaches(qc, id)
    if (info.ItemsAdded?.length || info.ItemsRemoved?.length || info.FoldersAddedTo?.length || info.FoldersRemovedFrom?.length) lists = true
    for (const id of info.ItemsUpdated ?? []) updated.add(id)
    if (lists || updated.size) scheduleLibrary()
  }

  const onUserUpdated = (dto: UserDto) => {
    const cur = useSessionStore.getState().current
    if (!cur || !sameId(dto.Id, cur.user.id)) return
    const old = cur.userDto
    const same =
      JSON.stringify([old.Name, old.PrimaryImageTag, old.Configuration, old.Policy]) === JSON.stringify([dto.Name, dto.PrimaryImageTag, dto.Configuration, dto.Policy])
    if (same) return
    useSessionStore.setState((s) => (s.current && sameId(s.current.user.id, dto.Id) ? { current: { ...s.current, userDto: { ...s.current.userDto, ...dto } } } : {}))
    // library order, hidden libraries, "hide watched in latest" and the like shape the drawer and Home
    invalidate((q) => {
      const k = q.queryKey
      return k[2] === 'userViews' || k[2] === 'libraries' || (k[2] === 'home' && (k[3] === 'settings' || k[3] === 'row'))
    })
  }

  const timers = new Set(['TimerCreated', 'TimerCancelled', 'SeriesTimerCreated', 'SeriesTimerCancelled'])

  return {
    handle: (m) => {
      const data = m.Data
      switch (m.MessageType) {
        case 'UserDataChanged': {
          const info = data as { UserId?: string; UserDataList?: UserItemDataDto[] } | undefined
          const cur = useSessionStore.getState().current
          if (cur && info?.UserId && !sameId(info.UserId, cur.user.id)) return
          onUserData(info?.UserDataList ?? [])
          return
        }
        case 'LibraryChanged':
          if (data && typeof data === 'object') onLibrary(data as LibraryUpdateInfo)
          return
        case 'UserUpdated':
          if (data && typeof data === 'object') onUserUpdated(data as UserDto)
          return
        case 'UserDeleted': {
          const cur = useSessionStore.getState().current
          if (cur && typeof data === 'string' && sameId(data, cur.user.id)) e.onUserDeleted()
          return
        }
        default:
          // a recording scheduled or cancelled (here or elsewhere): the guide's and the schedule's red marks
          if (m.MessageType && timers.has(m.MessageType)) invalidate((q) => q.queryKey[2] === 'livetv')
      }
    },
    reconnected: () => {
      lists = true
      scheduleLibrary()
    },
    flush: () => {
      flushUserData()
      flushLibrary()
    },
    reset: () => {
      if (userTimer) e.clearTimeout(userTimer)
      if (libraryTimer) e.clearTimeout(libraryTimer)
      userTimer = libraryTimer = null
      deps.clear()
      updated.clear()
      lists = false
    },
  }
}

/**
 * Feeds the live connection's messages into the query cache for whoever is signed in. After the connection was down
 * (a drop, or the tab let go of it while hidden), lists on screen are read again: missed changes are not resent.
 */
export function installLiveUpdates(qc: QueryClient): () => void {
  const live = createLiveUpdates(qc, { onUserDeleted: handleUnauthorized })
  const userOf = () => {
    const cur = useSessionStore.getState().current
    return cur ? `${cur.server.id}:${cur.user.id}` : null
  }
  let user = userOf()
  let seenUp = false
  const unsubscribeSession = useSessionStore.subscribe(() => {
    const next = userOf()
    if (next === user) return
    user = next
    seenUp = false
    live.reset()
  })
  const unsubscribe = subscribeLive({
    message: (m) => live.handle(m),
    status: (isUp) => {
      if (isUp && seenUp) live.reconnected()
      if (isUp) seenUp = true
    },
  })
  return () => {
    unsubscribe()
    unsubscribeSession()
    live.reset()
  }
}
