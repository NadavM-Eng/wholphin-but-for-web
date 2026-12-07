// The arithmetic of the round crop for a user picture: the picture covers a square view, can be moved and zoomed but never leaves a gap, and the part inside the view becomes the uploaded square.

export interface Crop {
  /** 1 = the picture just covers the view; up to MAX_ZOOM. */
  zoom: number
  /** Where the picture's top-left corner sits in the view, in view pixels (0 or less). */
  x: number
  y: number
}

export const MAX_ZOOM = 4

/** Pixels on screen per pixel of the picture. */
export function cropScale(img: { w: number; h: number }, view: number, zoom: number): number {
  return (view / Math.min(img.w, img.h)) * zoom
}

/** Keeps the picture covering the view. */
export function clampCrop(c: Crop, img: { w: number; h: number }, view: number): Crop {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, c.zoom))
  const s = cropScale(img, view, zoom)
  const clamp = (v: number, size: number) => Math.min(0, Math.max(view - size * s, v))
  return { zoom, x: clamp(c.x, img.w), y: clamp(c.y, img.h) }
}

/** The picture centred at zoom 1. */
export function centreCrop(img: { w: number; h: number }, view: number): Crop {
  const s = cropScale(img, view, 1)
  return { zoom: 1, x: (view - img.w * s) / 2, y: (view - img.h * s) / 2 }
}

/** Zoom by `factor` around a point of the view (the wheel's position), keeping that point still. */
export function zoomAt(c: Crop, img: { w: number; h: number }, view: number, factor: number, px = view / 2, py = view / 2): Crop {
  const before = cropScale(img, view, c.zoom)
  const zoom = Math.min(MAX_ZOOM, Math.max(1, c.zoom * factor))
  const after = cropScale(img, view, zoom)
  const k = after / before
  return clampCrop({ zoom, x: px - (px - c.x) * k, y: py - (py - c.y) * k }, img, view)
}

/** The square of the picture (in its own pixels) that the view shows. */
export function sourceSquare(c: Crop, img: { w: number; h: number }, view: number): { sx: number; sy: number; size: number } {
  const s = cropScale(img, view, c.zoom)
  // (+0 turns -0 into 0)
  return { sx: -c.x / s + 0, sy: -c.y / s + 0, size: view / s }
}
