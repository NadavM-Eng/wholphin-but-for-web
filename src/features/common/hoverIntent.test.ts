import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHoverIntent, HOVER_INTENT_MS, isFocusReturn } from './hoverIntent'

describe('hover intent', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    document.documentElement.setAttribute('data-pointer', '')
  })
  afterEach(() => {
    vi.useRealTimers()
    document.documentElement.removeAttribute('data-pointer')
  })

  it('does not fire while the keyboard owns the highlight (pointerover from content moving under the cursor)', () => {
    document.documentElement.removeAttribute('data-pointer')
    const h = createHoverIntent<number>()
    const fired: number[] = []
    h.over(1, () => fired.push(1))
    vi.advanceTimersByTime(HOVER_INTENT_MS * 2)
    expect(fired).toEqual([])
    // a real move later (data-pointer set) over the same card counts again
    document.documentElement.setAttribute('data-pointer', '')
    h.over(1, () => fired.push(1))
    vi.advanceTimersByTime(HOVER_INTENT_MS)
    expect(fired).toEqual([1])
  })

  it('fires only after the pointer rests on one key for the delay', () => {
    const h = createHoverIntent<number>()
    const fired: number[] = []
    h.over(1, () => fired.push(1))
    vi.advanceTimersByTime(HOVER_INTENT_MS - 10)
    h.over(2, () => fired.push(2))
    vi.advanceTimersByTime(HOVER_INTENT_MS - 10)
    expect(fired).toEqual([])
    vi.advanceTimersByTime(10)
    expect(fired).toEqual([2])
  })

  it('moving within the same key does not restart the delay; leaving cancels', () => {
    const h = createHoverIntent<string>()
    const fired: string[] = []
    h.over('a', () => fired.push('a'))
    vi.advanceTimersByTime(HOVER_INTENT_MS / 2)
    h.over('a', () => fired.push('a again'))
    vi.advanceTimersByTime(HOVER_INTENT_MS / 2)
    expect(fired).toEqual(['a'])
    h.over('b', () => fired.push('b'))
    h.leave()
    vi.advanceTimersByTime(HOVER_INTENT_MS * 2)
    expect(fired).toEqual(['a'])
    // after leaving, the same key counts as a new hover
    h.over('a', () => fired.push('a2'))
    vi.advanceTimersByTime(HOVER_INTENT_MS)
    expect(fired).toEqual(['a', 'a2'])
  })

  it('a null key (between cards) cancels without firing', () => {
    const h = createHoverIntent<number>()
    const fire = vi.fn()
    h.over(1, fire)
    h.over(null, fire)
    vi.advanceTimersByTime(HOVER_INTENT_MS * 2)
    expect(fire).not.toHaveBeenCalled()
  })
})

describe('isFocusReturn', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('is true only for focus coming back to the element that lost it to nothing, with no key or pointer press since', () => {
    document.body.innerHTML = '<button id="a">a</button><button id="b">b</button>'
    const a = document.getElementById('a')!
    const b = document.getElementById('b')!
    const seen: boolean[] = []
    const record = (e: FocusEvent) => seen.push(isFocusReturn(e))
    document.addEventListener('focusin', record)
    a.focus() // a first focus
    // the window or tab goes to the background and comes back (browsers blur and re-focus the focused element),
    // or a script blurs and re-focuses it
    a.blur()
    a.focus()
    b.focus() // a move from one element to another
    b.blur()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    b.focus() // a key pressed in between: the user's own move
    b.blur()
    window.dispatchEvent(new Event('pointerdown'))
    b.focus() // a press in between
    b.blur()
    a.focus() // another element than the one that lost focus
    document.removeEventListener('focusin', record)
    expect(seen).toEqual([false, true, false, false, false, false])
  })
})
