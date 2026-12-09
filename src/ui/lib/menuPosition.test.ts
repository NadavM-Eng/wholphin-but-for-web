// Tests of the menu placement helpers: a second-level menu beside its parent, or null when there is no room.
import { describe, expect, it } from 'vitest'
import { MENU_EDGE_MARGIN, submenuBeside } from './menuPosition'

const vp = { width: 1000, height: 600 }
const parent = { left: 100, right: 300, top: 50 }

describe('submenuBeside', () => {
  it('opens on the end side of the parent, its first row level with the row that opened it', () => {
    expect(submenuBeside(parent, 200, { width: 150, height: 100 }, vp, false, 4, 8)).toEqual({ left: 304, top: 192 })
  })

  it('opens on the left of the parent in a right-to-left page', () => {
    expect(submenuBeside({ left: 700, right: 900, top: 50 }, 200, { width: 150, height: 100 }, vp, true, 4)).toEqual({ left: 546, top: 200 })
  })

  it('moves up so a tall list stays in the window, never above the margin', () => {
    expect(submenuBeside(parent, 400, { width: 150, height: 300 }, vp, false, 4)).toEqual({ left: 304, top: 600 - MENU_EDGE_MARGIN - 300 })
    expect(submenuBeside(parent, 400, { width: 150, height: 900 }, vp, false, 4).top).toBe(MENU_EDGE_MARGIN)
  })

  it('stands against the window end edge when there is no room beside the parent (a phone)', () => {
    expect(submenuBeside({ left: 100, right: 900, top: 0 }, 0, { width: 150, height: 100 }, vp, false, 4)).toEqual({ left: 1000 - MENU_EDGE_MARGIN - 150, top: MENU_EDGE_MARGIN })
    expect(submenuBeside({ left: 60, right: 300, top: 0 }, 50, { width: 150, height: 100 }, vp, true, 4)).toEqual({ left: MENU_EDGE_MARGIN, top: 50 })
  })
})
