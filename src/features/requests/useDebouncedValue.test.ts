// Tests the search debounce: typing settles 300 ms after the last keystroke, the first value and clearing apply at once.
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REQUEST_SEARCH_DEBOUNCE_MS, useDebouncedValue } from './useDebouncedValue'

describe('useDebouncedValue', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('waits 300 ms', () => {
    expect(REQUEST_SEARCH_DEBOUNCE_MS).toBe(300)
  })

  it('takes the first value at once (a link with ?q=)', () => {
    const { result } = renderHook(({ v }) => useDebouncedValue(v), { initialProps: { v: 'harbor' } })
    expect(result.current).toBe('harbor')
  })

  it('settles 300 ms after the last keystroke, not before', () => {
    const { result, rerender } = renderHook(({ v }) => useDebouncedValue(v), { initialProps: { v: '' } })
    rerender({ v: 'h' })
    act(() => vi.advanceTimersByTime(200))
    rerender({ v: 'ha' })
    act(() => vi.advanceTimersByTime(200))
    rerender({ v: 'har' })
    act(() => vi.advanceTimersByTime(299))
    expect(result.current).toBe('')
    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toBe('har')
  })

  it('clears at once', () => {
    const { result, rerender } = renderHook(({ v }) => useDebouncedValue(v), { initialProps: { v: 'harbor' } })
    rerender({ v: '' })
    expect(result.current).toBe('')
  })

  it('a quick type-and-delete back to the settled text needs no new search', () => {
    const { result, rerender } = renderHook(({ v }) => useDebouncedValue(v), { initialProps: { v: 'harbor' } })
    rerender({ v: 'harbo' })
    act(() => vi.advanceTimersByTime(100))
    rerender({ v: 'harbor' })
    act(() => vi.advanceTimersByTime(500))
    expect(result.current).toBe('harbor')
  })
})
