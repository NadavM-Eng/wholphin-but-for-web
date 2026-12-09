import { dp } from '../../theme/scale'

/** Distance kept from the window edges by any menu. */
export const MENU_EDGE_MARGIN = 8
/** material3 MenuVerticalMargin: a menu dropped from an element keeps this far from the window's top and bottom. */
const MENU_VERTICAL_MARGIN_DP = 48

/** An element's box without its focus scale (a graphics layer upstream: the menu anchors to the layout bounds). */
function layoutRect(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  const w = el.offsetWidth || r.width
  const h = el.offsetHeight || r.height
  const cx = (r.left + r.right) / 2
  const cy = (r.top + r.bottom) / 2
  return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 }
}

/**
 * Where a menu of `size` dropped from `anchor` goes, in viewport pixels (material3 DropdownMenuPositionProvider):
 * start edges aligned; directly below the anchor, else directly above, else centred on its top, else 48dp from
 * the window edge nearer the anchor, which may cover the anchor (refshots 08-library-grid-dialogs-filter-dialog:
 * the menu starts 48dp from the top, over its button). A menu taller than the window minus both margins is
 * centred. Pass the menu's layout size (offsetWidth / offsetHeight), not its animated box.
 */
export function menuPositionBelow(anchor: HTMLElement, size: { width: number; height: number }): { left: number; top: number } {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const rtl = getComputedStyle(document.documentElement).direction === 'rtl'
  const r = layoutRect(anchor)
  const margin = Math.min(dp(MENU_VERTICAL_MARGIN_DP), Math.max(MENU_EDGE_MARGIN, (vh - size.height) / 2))
  const fits = (y: number) => y >= margin && y + size.height <= vh - margin
  const edge = (r.top + r.bottom) / 2 < vh / 2 ? margin : vh - margin - size.height
  const top = [r.bottom, r.top - size.height, r.top - size.height / 2].find(fits) ?? edge
  const left = rtl ? r.right - size.width : r.left
  return {
    left: Math.min(Math.max(MENU_EDGE_MARGIN, left), Math.max(MENU_EDGE_MARGIN, vw - size.width - MENU_EDGE_MARGIN)),
    top: Math.min(Math.max(MENU_EDGE_MARGIN, top), Math.max(MENU_EDGE_MARGIN, vh - size.height - MENU_EDGE_MARGIN)),
  }
}

type Box = { left: number; right: number; top: number }

/**
 * Web: where a second-level menu goes beside its open parent menu, in viewport pixels. It opens on the parent's end
 * side; where the window has no room there (a phone), it stands against the window's end edge and covers only the
 * ends of the parent's labels. Its first row lines up with the parent's row that opened it (`rowTop`, less the menu's
 * own top padding `padTop`), moved up as far as the window needs. Upstream drops the second menu 80 x 16dp from the
 * button, over its parent, which hid the parent's labels on a screen where both stay in view.
 */
export function submenuBeside(
  parent: Box,
  rowTop: number,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  rtl: boolean,
  gap: number,
  padTop = 0,
): { left: number; top: number } {
  const m = MENU_EDGE_MARGIN
  const beside = rtl ? parent.left - gap - size.width : parent.right + gap
  const fits = beside >= m && beside + size.width <= viewport.width - m
  const edge = rtl ? m : Math.max(m, viewport.width - m - size.width)
  const top = Math.max(m, Math.min(rowTop - padTop, viewport.height - m - size.height))
  return { left: fits ? beside : edge, top }
}
