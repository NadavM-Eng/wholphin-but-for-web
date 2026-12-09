// The sign-up list's live channel: one stream for every page that shows the list, changes folded into one read, a revision already seen reads nothing, and the up flag that turns the minute poll off.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHANGE_COALESCE_MS, joinSignupLive, signupLiveUp } from './signupLive'

function fakeEvents() {
  const streams: { onChange: (rev: number) => void; onStatus?: (up: boolean) => void; signal: AbortSignal }[] = []
  const events = vi.fn((onChange: (rev: number) => void, signal: AbortSignal, onStatus?: (up: boolean) => void) => {
    streams.push({ onChange, onStatus, signal })
    return new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve()))
  })
  return { events, streams }
}

describe('joinSignupLive', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('opens one stream for several pages and closes it when the last one leaves', () => {
    const { events, streams } = fakeEvents()
    const a = joinSignupLive(events, () => {})
    const b = joinSignupLive(events, () => {})
    expect(events).toHaveBeenCalledTimes(1)
    a()
    expect(streams[0]!.signal.aborted).toBe(false)
    b()
    expect(streams[0]!.signal.aborted).toBe(true)
  })

  it('reads once for a burst of changes, and not again for a revision it has seen (a reconnect with nothing new)', () => {
    const { events, streams } = fakeEvents()
    const refetch = vi.fn()
    const leave = joinSignupLive(events, refetch)
    const s = streams[0]!
    s.onChange(5)
    vi.advanceTimersByTime(CHANGE_COALESCE_MS)
    expect(refetch).toHaveBeenCalledTimes(1)
    s.onChange(6)
    s.onChange(7)
    s.onChange(8)
    vi.advanceTimersByTime(CHANGE_COALESCE_MS)
    expect(refetch).toHaveBeenCalledTimes(2)
    s.onChange(8)
    vi.advanceTimersByTime(CHANGE_COALESCE_MS)
    expect(refetch).toHaveBeenCalledTimes(2)
    leave()
  })

  it('reports up and down, and down once it has left', () => {
    const { events, streams } = fakeEvents()
    const leave = joinSignupLive(events, () => {})
    const status = streams[0]!.onStatus!
    status(true)
    expect(signupLiveUp()).toBe(true)
    status(false)
    expect(signupLiveUp()).toBe(false)
    status(true)
    leave()
    expect(signupLiveUp()).toBe(false)
  })
})
