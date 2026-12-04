// Unit tests of the interface scale: the automatic width steps and the override a page group (the admin panel) sets.
import { afterEach, describe, expect, it } from 'vitest'
import { getScale, initScale, setAutoScaleOverride } from './scale'

const width = (w: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w })
  window.dispatchEvent(new Event('resize'))
}

describe('interface scale', () => {
  afterEach(() => setAutoScaleOverride(null))

  it('grows with the window, and an override holds it whatever the width, until it is handed back', () => {
    initScale()
    width(1920)
    expect(getScale()).toBe(1.25)
    setAutoScaleOverride(1)
    expect(getScale()).toBe(1)
    expect(document.documentElement.style.fontSize).toBe('16px')
    width(2560)
    expect(getScale()).toBe(1)
    setAutoScaleOverride(null)
    expect(getScale()).toBe(1.5)
  })
})
