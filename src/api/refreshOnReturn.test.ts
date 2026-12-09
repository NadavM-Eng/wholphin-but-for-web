// Tests for refresh on return: back on the tab or window, stale queries on screen are read again, once, and random lists are left alone.
import { focusManager, QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { installRefreshOnReturn, isUnstableContent, refetchOnReturn, resetRefreshOnReturnForTests, RETURN_THROTTLE_MS } from './refreshOnReturn'

function target() {
  const listeners = new Map<string, (() => void)[]>()
  return {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (t: string, f: () => void) => void listeners.set(t, [...(listeners.get(t) ?? []), f]),
    removeEventListener: () => {},
    fire: (t: string) => listeners.get(t)?.forEach((f) => f()),
  }
}

afterEach(() => {
  resetRefreshOnReturnForTests()
  vi.useRealTimers()
})

describe('refresh on return', () => {
  it('reads stale queries on screen again when the tab or window is back, once per return, never while hidden', async () => {
    vi.useFakeTimers()
    const win = target()
    const doc = target()
    installRefreshOnReturn(win as never, doc as never)
    const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: refetchOnReturn, staleTime: 0, retry: false } } })
    qc.mount()
    const fetches: string[] = []
    const watch = (key: string) =>
      new QueryObserver(qc, { queryKey: [key], queryFn: () => (fetches.push(key), key) }).subscribe(() => {})
    const offs = [watch('a'), watch('Random-free'), new QueryObserver(qc, { queryKey: ['b', { sortBy: ['Random'] }], queryFn: () => (fetches.push('random'), 1) }).subscribe(() => {})]
    await vi.advanceTimersByTimeAsync(0)
    fetches.length = 0

    doc.visibilityState = 'hidden'
    doc.fire('visibilitychange')
    expect(focusManager.isFocused()).toBe(false)
    win.fire('focus')
    await vi.advanceTimersByTimeAsync(0)
    expect(fetches).toEqual([])

    doc.visibilityState = 'visible'
    doc.fire('visibilitychange')
    win.fire('focus')
    await vi.advanceTimersByTimeAsync(0)
    expect(fetches.sort()).toEqual(['Random-free', 'a'])

    fetches.length = 0
    await vi.advanceTimersByTimeAsync(RETURN_THROTTLE_MS)
    win.fire('focus')
    await vi.advanceTimersByTimeAsync(0)
    expect(fetches.sort()).toEqual(['Random-free', 'a'])
    offs.forEach((o) => o())
    qc.unmount()
  })

  it('knows random and outside-search lists', () => {
    expect(isUnstableContent({ queryKey: ['s', 'u', 'browse', 'suggestions', 'p'] })).toBe(true)
    expect(isUnstableContent({ queryKey: ['s', 'u', 'remote-subtitles', 'x'] })).toBe(true)
    expect(isUnstableContent({ queryKey: ['s', 'u', 'browse', 'grid', { sortBy: 'Random' }] })).toBe(true)
    expect(isUnstableContent({ queryKey: ['s', 'u', 'home', 'row', 'latest'] })).toBe(false)
    // the admin panel refreshes its own queries on return
    expect(refetchOnReturn({ queryKey: ['s', 'u', 'admin', 'sessions'] } as never)).toBe(false)
    expect(refetchOnReturn({ queryKey: ['s', 'u', 'home', 'row', 'latest'] } as never)).toBe(true)
  })
})
