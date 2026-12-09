// Tests for live updates: Jellyfin's messages become in-place patches and narrow, debounced refreshes of what is on screen.
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '../../stores/session'
import { itemQueryMeta } from './itemCache'
import { createLiveUpdates, LIBRARY_MIN_GAP_MS, LIBRARY_QUIET_MS, USER_DATA_QUIET_MS, type LiveUpdatesEnv } from './liveUpdates'

const S = 'srv'
const U = 'usr'
const item = (id: string, userData: Record<string, unknown> = {}) => ({ Id: id, Type: 'Episode', Name: id, UserData: { Played: false, IsFavorite: false, PlaybackPositionTicks: 0, ...userData } })

let qc: QueryClient
let hidden = false
let now = 0
const fetched: string[] = []
const unsubs: (() => void)[] = []

/** A query on screen (an observer is subscribed) that records each fetch. */
function onScreen(key: unknown[], data: unknown, deps: Parameters<typeof itemQueryMeta> = []) {
  const queryKey = [S, U, ...key]
  qc.setQueryData(queryKey, data)
  const o = new QueryObserver(qc, {
    queryKey,
    staleTime: Infinity,
    meta: itemQueryMeta(...deps),
    queryFn: () => {
      fetched.push(JSON.stringify(key))
      return data
    },
  })
  unsubs.push(o.subscribe(() => {}))
}

function live(extra: Partial<LiveUpdatesEnv> = {}) {
  const onUserDeleted = vi.fn()
  const l = createLiveUpdates(qc, {
    hidden: () => hidden,
    now: () => now,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
    onUserDeleted,
    ...extra,
  })
  return { l, onUserDeleted }
}

async function advance(ms: number) {
  now += ms
  await vi.advanceTimersByTimeAsync(ms)
}

beforeEach(() => {
  vi.useFakeTimers()
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  hidden = false
  now = 1_000_000
  fetched.length = 0
  useSessionStore.setState({
    current: { server: { id: S, name: 's', url: 'http://s', version: '10.11', lastUsed: 0 }, user: { id: U, serverId: S, name: 'u', accessToken: 't', primaryImageTag: null, pin: null, requireLogin: false, lastUsed: 0 }, userDto: { Id: U, Name: 'u', Configuration: { HidePlayedInLatest: true } }, api: {} as never },
  } as never)
})

afterEach(() => {
  for (const u of unsubs.splice(0)) u()
  qc.clear()
  vi.useRealTimers()
})

describe('UserDataChanged', () => {
  it('patches the card in place at once and reads the watch-state lists again after a short quiet', async () => {
    onScreen(['home', 'row', 'continue'], { items: [item('e1')] }, ['played', 'nextUp'])
    onScreen(['home', 'row', 'favorites'], { items: [] }, ['favorite'])
    const { l } = live()
    l.handle({ MessageType: 'UserDataChanged', Data: { UserId: U, UserDataList: [{ ItemId: 'e1', Key: 'k', Played: true, PlaybackPositionTicks: 0 }] } })
    expect(qc.getQueryData<{ items: ReturnType<typeof item>[] }>([S, U, 'home', 'row', 'continue'])?.items[0].UserData.Played).toBe(true)
    expect(fetched).toEqual([])
    await advance(USER_DATA_QUIET_MS)
    expect(fetched).toEqual([JSON.stringify(['home', 'row', 'continue'])])
  })

  it("does nothing for an echo of this tab's own change", async () => {
    onScreen(['home', 'row', 'continue'], { items: [item('e1', { Played: true })] }, ['played', 'nextUp'])
    const before = qc.getQueryState([S, U, 'home', 'row', 'continue'])?.dataUpdatedAt
    const { l } = live()
    l.handle({ MessageType: 'UserDataChanged', Data: { UserId: U, UserDataList: [{ ItemId: 'e1', Played: true }] } })
    await advance(USER_DATA_QUIET_MS * 3)
    expect(fetched).toEqual([])
    expect(qc.getQueryState([S, U, 'home', 'row', 'continue'])?.dataUpdatedAt).toBe(before)
  })

  it('a favourite mark reads only the favourite lists, although the message repeats every other field', async () => {
    onScreen(['home', 'row', 'continue'], { items: [item('e1', { LastPlayedDate: '2026-12-08T20:00:00Z' })] }, ['played', 'nextUp'])
    onScreen(['home', 'row', 'favorites'], { items: [] }, ['favorite'])
    const { l } = live()
    const all = { ItemId: 'e1', Played: false, PlayCount: 0, PlaybackPositionTicks: 0, PlayedPercentage: null, LastPlayedDate: '2026-12-08T20:00:00.0000000Z', IsFavorite: true }
    l.handle({ MessageType: 'UserDataChanged', Data: { UserId: U, UserDataList: [all] } })
    await advance(USER_DATA_QUIET_MS)
    expect(fetched).toEqual([JSON.stringify(['home', 'row', 'favorites'])])
  })

  it('reads the watch-state lists again for an item not on any page (started on another device)', async () => {
    onScreen(['home', 'row', 'continue'], { items: [] }, ['played', 'nextUp'])
    onScreen(['browse', 'favorites', 'x'], { items: [] }, ['favorite'])
    const { l } = live()
    l.handle({ MessageType: 'UserDataChanged', Data: { UserId: U, UserDataList: [{ ItemId: 'new', PlaybackPositionTicks: 5 }] } })
    await advance(USER_DATA_QUIET_MS)
    expect(fetched).toEqual([JSON.stringify(['home', 'row', 'continue'])])
  })

  it('ignores another user', async () => {
    onScreen(['home', 'row', 'continue'], { items: [item('e1')] }, ['played'])
    const { l } = live()
    l.handle({ MessageType: 'UserDataChanged', Data: { UserId: 'someone', UserDataList: [{ ItemId: 'e1', Played: true }] } })
    await advance(USER_DATA_QUIET_MS)
    expect(fetched).toEqual([])
    expect(qc.getQueryData<{ items: ReturnType<typeof item>[] }>([S, U, 'home', 'row', 'continue'])?.items[0].UserData.Played).toBe(false)
  })

  it('in a hidden tab only marks the lists stale (no reads)', async () => {
    hidden = true
    onScreen(['home', 'row', 'continue'], { items: [] }, ['played'])
    const { l } = live()
    l.handle({ MessageType: 'UserDataChanged', Data: { UserId: U, UserDataList: [{ ItemId: 'x', Played: true }] } })
    await advance(USER_DATA_QUIET_MS)
    expect(fetched).toEqual([])
    expect(qc.getQueryState([S, U, 'home', 'row', 'continue'])?.isInvalidated).toBe(true)
  })
})

describe('LibraryChanged', () => {
  it('drops removed items at once and reads the lists on screen again once, after a quiet moment', async () => {
    onScreen(['home', 'row', 'latest'], { items: [item('a'), item('b')] }, ['deleted'])
    onScreen(['browse', 'grid', { sort: 'Random' }], { items: [item('a')] })
    onScreen(['home', 'settings'], { rows: [] })
    const { l } = live()
    l.handle({ MessageType: 'LibraryChanged', Data: { ItemsRemoved: ['b'], ItemsAdded: ['c'] } })
    expect(qc.getQueryData<{ items: { Id: string }[] }>([S, U, 'home', 'row', 'latest'])?.items.map((i) => i.Id)).toEqual(['a'])
    l.handle({ MessageType: 'LibraryChanged', Data: { ItemsAdded: ['d'] } })
    await advance(LIBRARY_QUIET_MS)
    // the random grid and Home's row settings are left alone
    expect(fetched).toEqual([JSON.stringify(['home', 'row', 'latest'])])
  })

  it('during a scan refreshes at most once per minimum gap', async () => {
    onScreen(['home', 'row', 'latest'], { items: [] })
    const { l } = live()
    l.handle({ MessageType: 'LibraryChanged', Data: { ItemsAdded: ['1'] } })
    await advance(LIBRARY_QUIET_MS)
    expect(fetched).toHaveLength(1)
    for (let i = 0; i < 5; i++) {
      l.handle({ MessageType: 'LibraryChanged', Data: { ItemsAdded: [`x${i}`] } })
      await advance(LIBRARY_QUIET_MS)
    }
    expect(fetched).toHaveLength(1)
    await advance(LIBRARY_MIN_GAP_MS)
    expect(fetched).toHaveLength(2)
  })

  it('an updated item refreshes only the lists and pages that show it', async () => {
    onScreen(['home', 'row', 'latest'], { items: [item('a')] })
    onScreen(['home', 'row', 'other'], { items: [item('z')] })
    onScreen(['item', 'a'], item('a'))
    const { l } = live()
    l.handle({ MessageType: 'LibraryChanged', Data: { ItemsUpdated: ['a'] } })
    await advance(LIBRARY_QUIET_MS)
    expect(fetched.sort()).toEqual([JSON.stringify(['home', 'row', 'latest']), JSON.stringify(['item', 'a'])].sort())
  })
})

describe('the signed-in user', () => {
  it('UserUpdated with new settings updates the session and reads the libraries and Home rows again; the same user changes nothing', async () => {
    onScreen(['userViews'], [])
    onScreen(['home', 'row', 'latest'], { items: [] })
    const { l } = live()
    l.handle({ MessageType: 'UserUpdated', Data: { Id: U, Name: 'u', Configuration: { HidePlayedInLatest: true } } })
    await advance(10)
    expect(fetched).toEqual([])
    l.handle({ MessageType: 'UserUpdated', Data: { Id: U, Name: 'u', Configuration: { HidePlayedInLatest: false } } })
    await advance(10)
    expect(useSessionStore.getState().current?.userDto.Configuration?.HidePlayedInLatest).toBe(false)
    expect(fetched.sort()).toEqual([JSON.stringify(['home', 'row', 'latest']), JSON.stringify(['userViews'])].sort())
  })

  it('UserDeleted for this user signs out; for another user nothing happens', () => {
    const { l, onUserDeleted } = live()
    l.handle({ MessageType: 'UserDeleted', Data: 'other' })
    expect(onUserDeleted).not.toHaveBeenCalled()
    l.handle({ MessageType: 'UserDeleted', Data: U })
    expect(onUserDeleted).toHaveBeenCalledOnce()
  })

  it('a reconnect reads the lists on screen again', async () => {
    onScreen(['home', 'row', 'latest'], { items: [] })
    const { l } = live()
    l.reconnected()
    await advance(LIBRARY_QUIET_MS)
    expect(fetched).toHaveLength(1)
  })
})
