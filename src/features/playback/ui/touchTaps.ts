// Web addition: what a finger's tap on the video picture means (single tap, double tap on a side, double tap in the middle).

/** Two taps closer than this make a double tap. */
export const DOUBLE_TAP_MS = 300

/** A finger that moved further than this (CSS px) between down and up was a swipe, not a tap. */
export const TAP_SLOP_PX = 10
/** A finger that stayed down longer than this was a long press, not a tap. */
export const TAP_MAX_MS = 500

/** Whether a finger's release ends a tap: it went up near where it came down, and soon. */
export function isTap(down: { x: number; y: number; t: number }, up: { x: number; y: number; t: number }): boolean {
  return Math.hypot(up.x - down.x, up.y - down.y) <= TAP_SLOP_PX && up.t - down.t <= TAP_MAX_MS
}

/** Where on the picture a tap landed: the left third (-1), the middle third (0) or the right third (1), physical sides. */
export type TapSide = -1 | 0 | 1

export const tapSide = (x: number, left: number, width: number): TapSide => {
  const f = width > 0 ? (x - left) / width : 0.5
  return f < 1 / 3 ? -1 : f > 2 / 3 ? 1 : 0
}

/** The taps so far: when and where the last one landed, and whether it still waits to count as a single tap. */
export interface TapState {
  t: number
  side: TapSide
  pendingSingle: boolean
}

export const NO_TAP: TapState = { t: 0, side: 0, pendingSingle: false }

/**
 * `skip`: skip back (left third) or forward (right third) now; further quick taps on that side skip again.
 * `fullscreen`: a double tap in the middle third. `wait`: maybe a single tap; it shows or hides the controls when no
 * second tap follows within DOUBLE_TAP_MS. A double tap is one of these, never two.
 */
export type TapAction = 'skip' | 'fullscreen' | 'wait'

export function decideTap(prev: TapState, now: number, side: TapSide): { action: TapAction; next: TapState } {
  const quick = prev.t > 0 && now - prev.t < DOUBLE_TAP_MS
  // two taps in the SAME third: a middle tap and then a side tap are two single taps
  if (quick && side !== 0 && prev.side === side) {
    return { action: 'skip', next: { t: now, side, pendingSingle: false } }
  }
  if (quick && side === 0 && prev.side === 0 && prev.pendingSingle) {
    // a third quick tap starts anew
    return { action: 'fullscreen', next: NO_TAP }
  }
  return { action: 'wait', next: { t: now, side, pendingSingle: true } }
}
