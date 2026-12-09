// Pure helpers for a sideways-scrolling tab strip: where to scroll so no tab is cut at the start, and which edges hide more tabs.

/**
 * Scroll position (distance from the start edge) for a strip whose selected tab should sit near `target`: the start of
 * the last tab at or before `target`, so the first visible tab is whole ("Recommended", not "ommended"). Falls back to
 * `target` when snapping would push the selected tab (`selStart`, `selWidth`) past the end edge.
 */
export function snapToTabStart(target: number, tabStarts: readonly number[], selStart: number, selWidth: number, clientWidth: number): number {
  if (target <= 0) return 0
  let snapped = 0
  for (const s of tabStarts) if (s <= target && s > snapped) snapped = s
  return selStart + selWidth - snapped <= clientWidth ? snapped : target
}

/**
 * Which physical edges of a scroll box hide content. `scrollLeft` as browsers report it: 0 … max in a left-to-right
 * box, -max … 0 in a right-to-left one.
 */
export function hiddenEdges(scrollLeft: number, scrollWidth: number, clientWidth: number, rtl: boolean): { left: boolean; right: boolean } {
  const max = Math.max(0, scrollWidth - clientWidth)
  if (max < 1) return { left: false, right: false }
  const fromLeft = rtl ? scrollLeft + max : scrollLeft
  return { left: fromLeft > 1, right: fromLeft < max - 1 }
}
