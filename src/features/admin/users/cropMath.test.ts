import { describe, expect, it } from 'vitest'
import { centreCrop, clampCrop, sourceSquare, zoomAt } from './cropMath'

const img = { w: 800, h: 400 }
const view = 200

describe('round crop', () => {
  it('centres a wide picture so its height fills the view', () => {
    const c = centreCrop(img, view)
    expect(c).toEqual({ zoom: 1, x: -100, y: 0 })
    expect(sourceSquare(c, img, view)).toEqual({ sx: 200, sy: 0, size: 400 })
  })
  it('never leaves a gap when moved too far', () => {
    expect(clampCrop({ zoom: 1, x: 50, y: 30 }, img, view)).toEqual({ zoom: 1, x: 0, y: 0 })
    expect(clampCrop({ zoom: 1, x: -900, y: -30 }, img, view)).toEqual({ zoom: 1, x: -200, y: 0 })
  })
  it('zooms around a point and keeps it still; zoom stays between 1 and 4', () => {
    const c = zoomAt(centreCrop(img, view), img, view, 2)
    expect(c.zoom).toBe(2)
    expect(sourceSquare(c, img, view).size).toBe(200)
    expect(zoomAt(c, img, view, 10).zoom).toBe(4)
    expect(zoomAt(c, img, view, 0.01).zoom).toBe(1)
  })
})
