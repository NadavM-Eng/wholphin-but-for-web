import { describe, expect, it } from 'vitest'
import { DOUBLE_TAP_MS, NO_TAP, TAP_MAX_MS, TAP_SLOP_PX, decideTap, isTap, tapSide, type TapSide, type TapState } from './touchTaps'

/** Feeds taps (time, side) and returns the actions. */
function run(taps: Array<[number, TapSide]>) {
  let s: TapState = NO_TAP
  return taps.map(([t, side]) => {
    const r = decideTap(s, t, side)
    s = r.next
    return r.action
  })
}

describe('tapSide', () => {
  it('splits the picture into thirds', () => {
    expect(tapSide(10, 0, 300)).toBe(-1)
    expect(tapSide(150, 0, 300)).toBe(0)
    expect(tapSide(290, 0, 300)).toBe(1)
  })
})

describe('decideTap', () => {
  it('a single tap waits (it becomes show / hide controls)', () => {
    expect(run([[1000, 0]])).toEqual(['wait'])
    expect(run([[1000, 1]])).toEqual(['wait'])
  })

  it('a double tap on a side skips and does nothing else; further quick taps skip again', () => {
    expect(run([[1000, 1], [1200, 1]])).toEqual(['wait', 'skip'])
    expect(run([[1000, -1], [1200, -1], [1400, -1]])).toEqual(['wait', 'skip', 'skip'])
  })

  it('a double tap in the middle is fullscreen, never a skip', () => {
    expect(run([[1000, 0], [1200, 0]])).toEqual(['wait', 'fullscreen'])
    // a third quick tap starts anew
    expect(run([[1000, 0], [1200, 0], [1400, 0]])).toEqual(['wait', 'fullscreen', 'wait'])
  })

  it('a double tap is two taps in the same third: a middle tap then a quick side tap are two single taps', () => {
    expect(run([[1000, 0], [1200, 1]])).toEqual(['wait', 'wait'])
    expect(run([[1000, -1], [1200, 0]])).toEqual(['wait', 'wait'])
  })

  it('taps on opposite sides or too far apart are single taps', () => {
    expect(run([[1000, -1], [1200, 1]])).toEqual(['wait', 'wait'])
    expect(run([[1000, 0], [1000 + DOUBLE_TAP_MS + 1, 0]])).toEqual(['wait', 'wait'])
  })

  it('after skipping, a quick middle tap is a single tap, not fullscreen', () => {
    expect(run([[1000, 1], [1200, 1], [1400, 0]])).toEqual(['wait', 'skip', 'wait'])
  })
})

describe('isTap (a release that ends a tap, not a swipe or a long press)', () => {
  const down = { x: 100, y: 200, t: 1000 }
  it('a quick release near the press is a tap', () => {
    expect(isTap(down, { x: 104, y: 203, t: 1150 })).toBe(true)
    expect(isTap(down, { x: 100 + TAP_SLOP_PX, y: 200, t: 1000 + TAP_MAX_MS })).toBe(true)
  })
  it('a finger that moved is a swipe', () => {
    expect(isTap(down, { x: 100 + TAP_SLOP_PX + 1, y: 200, t: 1100 })).toBe(false)
    expect(isTap(down, { x: 100, y: 260, t: 1100 })).toBe(false)
  })
  it('a finger that stayed down is a long press', () => {
    expect(isTap(down, { x: 100, y: 200, t: 1000 + TAP_MAX_MS + 1 })).toBe(false)
  })
})
