// Tests for where the Columns pop-up opens: end-aligned with its button, inside the window, scrolling when tall.
import { describe, expect, it } from 'vitest'
import { endAlignedBelow } from './ColumnsMenu'

const button = { left: 1700, right: 1820, top: 240, bottom: 280 }

describe('endAlignedBelow', () => {
  it('lines up the end edges, under the button, as tall as the room below', () => {
    expect(endAlignedBelow(button, { width: 300, height: 500 }, 1920, 1080, false, 16)).toEqual({ left: 1520, top: 284, maxHeight: 780 })
  })
  it('keeps 16px from the window sides', () => {
    expect(endAlignedBelow({ ...button, left: 1850, right: 1915 }, { width: 300, height: 500 }, 1920, 1080, false, 16).left).toBe(1604)
    expect(endAlignedBelow({ left: 4, right: 100, top: 240, bottom: 280 }, { width: 300, height: 500 }, 1920, 1080, true, 16).left).toBe(16)
  })
  it('opens above the button when the room below is short', () => {
    const p = endAlignedBelow({ ...button, top: 900, bottom: 940 }, { width: 300, height: 500 }, 1920, 1080, false, 16)
    expect(p).toEqual({ left: 1520, top: 396, maxHeight: 880 })
  })
})
