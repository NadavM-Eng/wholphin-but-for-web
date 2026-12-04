import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REARM_AFTER_MS, useCloseOnBack } from './useCloseOnBack'

/**
 * A stand-in for the browser's CloseWatcher: `back()` is what Android's Back does to the newest live watcher, and
 * `groupBack(n)` what it does to a group of the newest n (watchers made without a fresh user activation). A close
 * request destroys the watcher, as in the browser.
 */
class FakeWatcher {
  static live: FakeWatcher[] = []
  onclose: ((e: Event) => void) | null = null
  constructor() {
    FakeWatcher.live.push(this)
  }
  destroy() {
    FakeWatcher.live = FakeWatcher.live.filter((w) => w !== this)
  }
  static back() {
    FakeWatcher.groupBack(1)
  }
  static groupBack(n: number) {
    const group = FakeWatcher.live.slice(-n).reverse()
    for (const w of group) {
      w.destroy()
      w.onclose?.(new Event('close'))
    }
  }
}

describe('useCloseOnBack', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    FakeWatcher.live = []
    ;(window as unknown as { CloseWatcher?: unknown }).CloseWatcher = FakeWatcher
  })
  afterEach(() => {
    vi.useRealTimers()
    delete (window as unknown as { CloseWatcher?: unknown }).CloseWatcher
  })

  it('Back closes the open overlay; nothing is watched while it is closed', () => {
    const onClose = vi.fn()
    const { rerender } = renderHook(({ open }) => useCloseOnBack(open, onClose), { initialProps: { open: false } })
    expect(FakeWatcher.live).toHaveLength(0)
    rerender({ open: true })
    expect(FakeWatcher.live).toHaveLength(1)
    FakeWatcher.back()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closing the overlay another way leaves nothing behind for the next Back', () => {
    const onClose = vi.fn()
    const { rerender } = renderHook(({ open }) => useCloseOnBack(open, onClose), { initialProps: { open: true } })
    rerender({ open: false })
    expect(FakeWatcher.live).toHaveLength(0)
  })

  it('an overlay that stays open after Back (onClose asked to confirm) is watched again, so the next Back reaches it too', () => {
    const onClose = vi.fn()
    renderHook(() => useCloseOnBack(true, onClose))
    FakeWatcher.back()
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(FakeWatcher.live).toHaveLength(0)
    vi.advanceTimersByTime(REARM_AFTER_MS)
    expect(FakeWatcher.live).toHaveLength(1)
    FakeWatcher.back()
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('an overlay that closed on Back is not watched again', () => {
    const onClose = vi.fn()
    const { rerender } = renderHook(({ open }) => useCloseOnBack(open, onClose), { initialProps: { open: true } })
    FakeWatcher.back()
    rerender({ open: false })
    vi.advanceTimersByTime(REARM_AFTER_MS * 2)
    expect(FakeWatcher.live).toHaveLength(0)
  })

  it('stacked overlays close one Back at a time, the newest first', () => {
    const outer = vi.fn()
    const inner = vi.fn()
    renderHook(() => useCloseOnBack(true, outer))
    const innerHook = renderHook(() => useCloseOnBack(true, inner))
    FakeWatcher.back()
    expect(inner).toHaveBeenCalledTimes(1)
    expect(outer).not.toHaveBeenCalled()
    innerHook.unmount()
    FakeWatcher.back()
    expect(outer).toHaveBeenCalledTimes(1)
  })

  it('a Back that closes a group of watchers acts on the overlay opened last only; the other keeps its place', () => {
    const outer = vi.fn()
    const inner = vi.fn()
    renderHook(() => useCloseOnBack(true, outer))
    const innerHook = renderHook(() => useCloseOnBack(true, inner))
    FakeWatcher.groupBack(2)
    expect(inner).toHaveBeenCalledTimes(1)
    expect(outer).not.toHaveBeenCalled()
    innerHook.unmount()
    vi.advanceTimersByTime(REARM_AFTER_MS)
    expect(FakeWatcher.live).toHaveLength(1)
    FakeWatcher.back()
    expect(outer).toHaveBeenCalledTimes(1)
  })

  it("the close request of an Escape key press is left to the overlay's own Escape handling", () => {
    const onClose = vi.fn()
    renderHook(() => useCloseOnBack(true, onClose))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    FakeWatcher.back()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('does nothing in a browser without CloseWatcher', () => {
    delete (window as unknown as { CloseWatcher?: unknown }).CloseWatcher
    const onClose = vi.fn()
    expect(() => renderHook(() => useCloseOnBack(true, onClose))).not.toThrow()
  })
})
