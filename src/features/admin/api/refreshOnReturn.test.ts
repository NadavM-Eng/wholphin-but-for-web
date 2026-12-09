// Coming back to the admin tab: when it refreshes, how often, and which queries it leaves alone; and the socket sink folding bursts of invalidations into one.
import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { adminKey } from './keys'
import { queryClientSink, INVALIDATE_COALESCE_MS } from './liveReducer'
import { AWAY_MS, refreshAdminQueries, refreshOnReturn, RETURN_THROTTLE_MS, watchReturn, type ReturnEnv } from './refreshOnReturn'

function fakeEnv(hidden = false) {
  const listeners = new Map<string, () => void>()
  let t = 1_000_000
  let isHidden = hidden
  const env: ReturnEnv = {
    listen: (target, type, f) => {
      listeners.set(`${target}:${type}`, f)
      return () => void listeners.delete(`${target}:${type}`)
    },
    hidden: () => isHidden,
    now: () => t,
  }
  return {
    env,
    listeners,
    wait: (ms: number) => void (t += ms),
    hide: () => {
      isHidden = true
      listeners.get('document:visibilitychange')?.()
    },
    show: () => {
      isHidden = false
      listeners.get('document:visibilitychange')?.()
    },
    blur: () => listeners.get('window:blur')?.(),
    focus: () => listeners.get('window:focus')?.(),
  }
}

describe('watchReturn', () => {
  it('refreshes after the tab was hidden long enough, not after a glance', () => {
    const f = fakeEnv()
    const onReturn = vi.fn()
    watchReturn(onReturn, f.env)
    f.hide()
    f.wait(AWAY_MS - 1)
    f.show()
    expect(onReturn).not.toHaveBeenCalled()
    f.hide()
    f.wait(AWAY_MS)
    f.show()
    expect(onReturn).toHaveBeenCalledTimes(1)
  })

  it('counts a window that lost focus as away, and folds the hidden + blur + focus of one return into one refresh', () => {
    const f = fakeEnv()
    const onReturn = vi.fn()
    watchReturn(onReturn, f.env)
    f.blur()
    f.hide()
    f.wait(60_000)
    f.show()
    f.focus()
    expect(onReturn).toHaveBeenCalledTimes(1)
    f.wait(RETURN_THROTTLE_MS - 1)
    f.blur()
    f.wait(1)
    f.focus()
    expect(onReturn).toHaveBeenCalledTimes(1)
  })

  it('treats a page opened in the background as away', () => {
    const f = fakeEnv(true)
    const onReturn = vi.fn()
    watchReturn(onReturn, f.env)
    f.wait(AWAY_MS)
    f.show()
    expect(onReturn).toHaveBeenCalledTimes(1)
  })

  it('stops listening when left', () => {
    const f = fakeEnv()
    watchReturn(vi.fn(), f.env)()
    expect(f.listeners.size).toBe(0)
  })
})

describe('refreshAdminQueries', () => {
  it('reads the pages again but never the steady lists or what only the socket writes', () => {
    expect(refreshOnReturn({ queryKey: adminKey('users', 'list') })).toBe(true)
    expect(refreshOnReturn({ queryKey: adminKey('users', 'one', 'u1') })).toBe(true)
    expect(refreshOnReturn({ queryKey: adminKey('libraries', 'cultures') })).toBe(false)
    expect(refreshOnReturn({ queryKey: adminKey('live', 'refreshProgress') })).toBe(false)
  })

  it('keeps the data on screen while it reads again, and touches no query outside the admin panel', async () => {
    const qc = new QueryClient()
    qc.setQueryData(adminKey('users', 'list'), ['old'])
    qc.setQueryData(['srv', 'usr', 'home'], ['viewer'])
    await refreshAdminQueries(qc)
    expect(qc.getQueryState(adminKey('users', 'list'))?.isInvalidated).toBe(true)
    expect(qc.getQueryData(adminKey('users', 'list'))).toEqual(['old'])
    expect(qc.getQueryState(['srv', 'usr', 'home'])?.isInvalidated).toBe(false)
  })
})

describe('queryClientSink', () => {
  afterEach(() => vi.useRealTimers())

  it('folds a burst of invalidations of one key into one', () => {
    vi.useFakeTimers()
    const qc = new QueryClient()
    const invalidate = vi.spyOn(qc, 'invalidateQueries')
    const sink = queryClientSink(qc, () => {}, () => {})
    sink.invalidate(adminKey('users', 'list'))
    sink.invalidate(adminKey('users', 'list'))
    sink.invalidate(adminKey('devices'))
    expect(invalidate).not.toHaveBeenCalled()
    vi.advanceTimersByTime(INVALIDATE_COALESCE_MS)
    expect(invalidate).toHaveBeenCalledTimes(2)
    sink.invalidate(adminKey('users', 'list'))
    vi.advanceTimersByTime(INVALIDATE_COALESCE_MS)
    expect(invalidate).toHaveBeenCalledTimes(3)
  })
})
