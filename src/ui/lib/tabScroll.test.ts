// Tests of the tab strip's scroll helpers: whole first tab, and the edges that hide more tabs.
import { describe, expect, it } from 'vitest'
import { hiddenEdges, snapToTabStart } from './tabScroll'

describe('snapToTabStart', () => {
  const starts = [0, 140, 250, 390]
  it('starts the strip at a tab, not inside one', () => {
    expect(snapToTabStart(29, starts, 140, 110, 380)).toBe(0)
    expect(snapToTabStart(279, starts, 390, 90, 380)).toBe(250)
  })

  it('keeps the selected tab whole: no snap when it would leave the strip', () => {
    expect(snapToTabStart(150, starts, 250, 300, 380)).toBe(150)
  })

  it('never scrolls before the start', () => {
    expect(snapToTabStart(-20, starts, 0, 140, 380)).toBe(0)
  })
})

describe('hiddenEdges', () => {
  it('left to right: more on the right at the start, on both sides in the middle, on the left at the end', () => {
    expect(hiddenEdges(0, 600, 380, false)).toEqual({ left: false, right: true })
    expect(hiddenEdges(100, 600, 380, false)).toEqual({ left: true, right: true })
    expect(hiddenEdges(220, 600, 380, false)).toEqual({ left: true, right: false })
  })

  it('right to left (negative scrollLeft): more on the left at the start', () => {
    expect(hiddenEdges(0, 600, 380, true)).toEqual({ left: true, right: false })
    expect(hiddenEdges(-220, 600, 380, true)).toEqual({ left: false, right: true })
  })

  it('nothing hidden when everything fits', () => {
    expect(hiddenEdges(0, 380, 380, false)).toEqual({ left: false, right: false })
  })
})
