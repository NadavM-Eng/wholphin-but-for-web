// Where an admin tooltip goes: above its anchor (arrow down), below when the top edge is too close, slid inward near the side edges with the arrow kept on the anchor (components sheet K-Popups).

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

export interface TipPlace {
  left: number
  top: number
  side: 'above' | 'below'
  /** The arrow's centre from the tooltip's left edge. */
  arrowX: number
}

/** Gap between anchor and tooltip (the arrow sits in it), the margin kept from the window edges, the arrow's half width. */
export const TIP_GAP = 10
export const TIP_MARGIN = 8
const ARROW_INSET = 12

export function placeTip(anchor: Box, tip: { width: number; height: number }, view: { width: number; height: number }): TipPlace {
  const roomAbove = anchor.top - TIP_GAP - TIP_MARGIN
  const roomBelow = view.height - (anchor.top + anchor.height) - TIP_GAP - TIP_MARGIN
  const side = roomAbove >= tip.height || roomAbove >= roomBelow ? 'above' : 'below'
  const top = side === 'above' ? anchor.top - TIP_GAP - tip.height : anchor.top + anchor.height + TIP_GAP
  const centre = anchor.left + anchor.width / 2
  const maxLeft = Math.max(TIP_MARGIN, view.width - TIP_MARGIN - tip.width)
  const left = Math.min(Math.max(centre - tip.width / 2, TIP_MARGIN), maxLeft)
  const arrowX = Math.min(Math.max(centre - left, ARROW_INSET), Math.max(ARROW_INSET, tip.width - ARROW_INSET))
  return { left, top: Math.max(TIP_MARGIN, top), side, arrowX }
}

/** True when the element's text is cut off (a tooltip marked "overflow" shows only then). */
export function isCut(el: HTMLElement): boolean {
  if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) return true
  for (const c of el.children) if (c instanceof HTMLElement && (c.scrollWidth > c.clientWidth + 1)) return true
  return false
}
