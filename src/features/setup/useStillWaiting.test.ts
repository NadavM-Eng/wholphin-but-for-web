// The sign-in page's "still loading" line appears only after a real wait, and goes when the wait ends.
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStillWaiting } from './useStillWaiting'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('useStillWaiting', () => {
  it('turns true only after the wait, and false when the wait ends', () => {
    const { result, rerender } = renderHook(({ waiting }) => useStillWaiting(waiting, 3000), { initialProps: { waiting: true } })
    expect(result.current).toBe(false)
    act(() => vi.advanceTimersByTime(2999))
    expect(result.current).toBe(false)
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toBe(true)
    rerender({ waiting: false })
    expect(result.current).toBe(false)
  })

  it('starts counting again for a new wait (Retry)', () => {
    const { result, rerender } = renderHook(({ waiting }) => useStillWaiting(waiting, 3000), { initialProps: { waiting: true } })
    act(() => vi.advanceTimersByTime(3000))
    rerender({ waiting: false })
    rerender({ waiting: true })
    expect(result.current).toBe(false)
    act(() => vi.advanceTimersByTime(3000))
    expect(result.current).toBe(true)
  })

  it('a quick answer never shows it', () => {
    const { result, rerender } = renderHook(({ waiting }) => useStillWaiting(waiting, 3000), { initialProps: { waiting: true } })
    act(() => vi.advanceTimersByTime(800))
    rerender({ waiting: false })
    act(() => vi.advanceTimersByTime(5000))
    expect(result.current).toBe(false)
  })
})
