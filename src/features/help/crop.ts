// Which part of a step's screenshot the picture frame shows: the full width, and the height that fits the frame's shape around the spot to tap.
import type { ShotInfo } from './guides'

/** The picture frame's shape (designer: 328 x 392). */
export const FRAME_W = 328
export const FRAME_H = 392

/**
 * Which part of the picture the frame shows: its full width, and the height that fits the frame's shape, placed so the
 * spot sits in the middle (kept inside the picture). Returns the shown slice's top and height as fractions of the
 * picture's height.
 */
export function cropFor(shot: Pick<ShotInfo, 'width' | 'height' | 'spot'>): { top: number; height: number } {
  const height = Math.min(1, (FRAME_H / FRAME_W) * (shot.width / shot.height))
  const s = shot.spot
  const centre = s ? s.y + s.h / 2 : 0
  const top = Math.min(Math.max(centre - height / 2, 0), 1 - height)
  return { top, height }
}
