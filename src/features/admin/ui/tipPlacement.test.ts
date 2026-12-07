import { describe, expect, it } from 'vitest'
import { placeTip, TIP_GAP, TIP_MARGIN } from './tipPlacement'

const view = { width: 1000, height: 800 }
const tip = { width: 200, height: 40 }

describe('placeTip', () => {
  it('goes above the anchor, centred, arrow in the middle', () => {
    const p = placeTip({ left: 400, top: 300, width: 100, height: 20 }, tip, view)
    expect(p).toEqual({ left: 350, top: 300 - TIP_GAP - 40, side: 'above', arrowX: 100 })
  })
  it('flips below near the top edge', () => {
    const p = placeTip({ left: 400, top: 20, width: 100, height: 20 }, tip, view)
    expect(p.side).toBe('below')
    expect(p.top).toBe(20 + 20 + TIP_GAP)
  })
  it('slides inward near the end edge and keeps the arrow on the anchor', () => {
    const p = placeTip({ left: 960, top: 300, width: 30, height: 20 }, tip, view)
    expect(p.left).toBe(1000 - TIP_MARGIN - 200)
    expect(p.arrowX).toBe(975 - p.left)
  })
  it('slides inward near the start edge; the arrow never leaves the tooltip', () => {
    const p = placeTip({ left: 0, top: 300, width: 4, height: 20 }, tip, view)
    expect(p.left).toBe(TIP_MARGIN)
    expect(p.arrowX).toBe(12)
  })
})
