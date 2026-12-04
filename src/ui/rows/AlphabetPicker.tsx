import clsx from 'clsx'
import { useEffect, useRef, type PointerEvent } from 'react'
import { handleListArrowKeys } from '../lib/focus'
import { JUMP_LETTERS } from '../lib/letters'
import styles from './AlphabetPicker.module.css'
import { letterAtRects, letterByShare, letterRects, type LetterRect } from './letterAt'

export type AlphabetPickerProps = {
  /** The current letter (first letter of the focused item's sort name; digits map to '#'). */
  current: string
  onSelect: (letter: string) => void
  letters?: string
  label?: string
  className?: string
}

/**
 * Upstream `AlphabetButtons` (`ui/detail/CardGrid.kt:509-620`): a column of 14dp circular letter
 * buttons (bodySmall) 1.1dp apart. Unfocused picker: current letter in `tertiary` on a button
 * background, others dimmed to 25%; while the picker has focus everything is at 85% and the focused letter is an
 * onSurface circle with inverseOnSurface text.
 */
export function AlphabetPicker({ current, onSelect, letters = JUMP_LETTERS, label, className }: AlphabetPickerProps) {
  const list = useRef<HTMLDivElement>(null)
  // Web, touch: a finger slides along the column and the letter under it is chosen as it goes (Android's contact
  // list); the letters are too small to hit one by one. The press's own click is then not chosen again.
  // the letters' places are taken when the finger lands: a jump can move the column under a finger at rest
  // A column taller than its box (a phone in landscape) cannot scroll under a finger that picks: the finger's place
  // over the visible height then stands for the whole alphabet, so every letter can be reached.
  const scrub = useRef<{ id: number; last: string | null; rects: LetterRect[]; squeezed: { top: number; height: number } | null } | null>(null)
  const scrubbedAt = useRef(0)
  const pick = (y: number) => {
    const s = scrub.current
    if (!s) return
    const l = s.squeezed ? letterByShare(s.rects, (y - s.squeezed.top) / s.squeezed.height) : letterAtRects(s.rects, y)
    if (l && l !== s.last) {
      s.last = l
      onSelect(l)
    }
  }
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return
    const box = list.current
    const r = box?.getBoundingClientRect()
    const squeezed = box && r && box.scrollHeight > box.clientHeight + 1 ? { top: r.top, height: box.clientHeight } : null
    scrub.current = { id: e.pointerId, last: null, rects: box ? letterRects(box) : [], squeezed }
    e.currentTarget.setPointerCapture?.(e.pointerId)
    pick(e.clientY)
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (scrub.current?.id === e.pointerId) pick(e.clientY)
  }
  const endScrub = (e: PointerEvent<HTMLDivElement>) => {
    if (scrub.current?.id !== e.pointerId) return
    if (scrub.current.last) scrubbedAt.current = Date.now()
    scrub.current = null
  }

  // Keep the current letter visible when the list is shorter than the alphabet.
  useEffect(() => {
    const box = list.current
    const el = box?.querySelector<HTMLElement>(`[data-letter="${CSS.escape(current)}"]`)
    if (!box || !el) return
    // Scroll only the picker itself (scrollIntoView would also scroll the page).
    const top = el.offsetTop - box.offsetTop
    if (top < box.scrollTop) box.scrollTop = top
    else if (top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + el.offsetHeight - box.clientHeight
  }, [current])

  return (
    <div
      ref={list}
      role="toolbar"
      aria-orientation="vertical"
      aria-label={label}
      data-focus-enter="current"
      className={clsx(styles.picker, className)}
      // a plain LazyColumn upstream: Up on the first letter and Down on the last do not wrap around
      onKeyDown={(e) => list.current && handleListArrowKeys(e, list.current, undefined, false)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endScrub}
      onPointerCancel={endScrub}
    >
      {Array.from(letters).map((l) => (
        <button
          key={l}
          type="button"
          data-letter={l}
          data-focusable
          aria-current={l === current || undefined}
          tabIndex={l === current ? 0 : -1}
          className={clsx(styles.letter, l === current && styles.current)}
          onClick={() => {
            // the finger already chose its letter while sliding
            if (Date.now() - scrubbedAt.current < 500) return
            onSelect(l)
          }}
        >
          {l}
        </button>
      ))}
    </div>
  )
}

