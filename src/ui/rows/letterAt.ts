// Which letter of the grid's letter column a finger is on (AlphabetPicker: sliding along the column picks letters).

/**
 * The letter whose button spans `y` (CSS px) in the picker, or the nearest one above / below the column; null for
 * an empty picker. A finger between two letters (the 1.1dp gap) gets the one it is closer to.
 */
export function letterAtY(box: HTMLElement, y: number): string | null {
  return letterAtRects(letterRects(box), y)
}

export interface LetterRect {
  l: string
  top: number
  bottom: number
}

/** Where each letter of the picker is, top to bottom (CSS px). */
export function letterRects(box: HTMLElement): LetterRect[] {
  return Array.from(box.querySelectorAll<HTMLElement>('[data-letter]'), (el) => {
    const r = el.getBoundingClientRect()
    return { l: el.dataset.letter ?? '', top: r.top, bottom: r.bottom }
  })
}

export function letterAtRects(rects: readonly LetterRect[], y: number): string | null {
  let best: { l: string; d: number } | null = null
  for (const r of rects) {
    const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0
    if (!best || d < best.d) best = { l: r.l, d }
    if (d === 0) break
  }
  return best?.l || null
}

/**
 * The letter at `share` (0 = top, 1 = bottom) of the whole alphabet, for a column taller than its box: the finger's
 * place over the visible height stands for the whole column, so the first and the last letter are both reachable.
 */
export function letterByShare(rects: readonly LetterRect[], share: number): string | null {
  if (rects.length === 0) return null
  const i = Math.min(rects.length - 1, Math.max(0, Math.floor(share * rects.length)))
  return rects[i].l || null
}
