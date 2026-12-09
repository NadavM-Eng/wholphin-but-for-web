// After an approval the phone leaves: a tab the app opened closes itself; any other tab (the camera app's) becomes Home at once.
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { isolateIn, leaveAfterApproval } from './leaveQuickConnect'

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('leaving after an approval', () => {
  it('goes Home at once in a tab nobody opened by script', () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined)
    const home = vi.fn()
    leaveAfterApproval(home)
    expect(close).not.toHaveBeenCalled()
    expect(home).toHaveBeenCalledTimes(1)
  })

  it('tries to close a tab the app opened, and goes Home when the browser keeps it open', () => {
    vi.useFakeTimers()
    const before = Object.getOwnPropertyDescriptor(window, 'opener')
    Object.defineProperty(window, 'opener', { value: {}, configurable: true, writable: true })
    onTestFinished(() => {
      if (before) Object.defineProperty(window, 'opener', before)
      else Reflect.deleteProperty(window, 'opener')
    })
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined)
    const home = vi.fn()
    leaveAfterApproval(home)
    expect(close).toHaveBeenCalledTimes(1)
    expect(home).not.toHaveBeenCalled()
    vi.advanceTimersByTime(300)
    expect(home).toHaveBeenCalledTimes(1)
  })

  it("isolates a label in the page's direction", () => {
    expect(isolateIn('ltr', 'x')).toBe('⁦x⁩')
    expect(isolateIn('rtl', 'x')).toBe('⁧x⁩')
  })
})
