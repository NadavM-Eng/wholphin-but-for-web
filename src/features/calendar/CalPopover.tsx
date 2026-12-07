// An anchored calendar pop-up (view menu, filter panel, "N more" day list, right-click menu): opens under its button or at the pointer, start- or end-aligned, closes on Escape or a press outside, and gives focus back.
import clsx from 'clsx'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { focusableIn, handleListArrowKeys } from '../../ui/lib/focus'
import { captureOpeners, focusFromScript, holdFocusLook, keepFocusThroughPress, liveOpener, registerOverlay, restoreFocusToOpeners } from '../../ui/lib/inputModality'
import { useCloseOnBack } from '../../ui/lib/useCloseOnBack'
import { dp } from '../../theme/scale'
import cal from './calendar.module.css'
import type { MenuAnchor } from './calendarUiContext'
import styles from './CalPopover.module.css'

export type CalPopoverProps = {
  open: boolean
  anchor: MenuAnchor | null
  onClose: () => void
  children: ReactNode
  /** Which edge of the anchor the pop-up lines up with (logical: `end` is the left in Hebrew). */
  align?: 'start' | 'end'
  /** Gap under the anchor, dp (4 under buttons). */
  gap?: number
  role?: 'menu' | 'dialog'
  label?: string
  className?: string
  /** Up/Down move between the items (menus). */
  listKeys?: boolean
  /** Marker for tests and the code map. */
  'data-calendar-popup'?: string
}

const MARGIN = 8

export function CalPopover({
  open,
  anchor,
  onClose,
  children,
  align = 'start',
  gap = 4,
  role = 'dialog',
  label,
  className,
  listKeys,
  ...rest
}: CalPopoverProps) {
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const onCloseRef = useRef(onClose)
  const anchorRef = useRef(anchor)
  useLayoutEffect(() => {
    onCloseRef.current = onClose
    anchorRef.current = anchor
  })
  useCloseOnBack(open, () => onCloseRef.current())
  const anchorKey = anchor == null ? null : anchor instanceof HTMLElement ? anchor : `${anchor.x},${anchor.y}`

  // Placement: under the anchor (above when there is no room), aligned to its start or end edge, kept on screen.
  useLayoutEffect(() => {
    const a = anchorRef.current
    const el = box.current
    if (!open || !a || !el) {
      setPos(null)
      return
    }
    const place = () => {
      const w = el.offsetWidth
      const h = el.offsetHeight
      const vw = window.innerWidth
      const vh = window.innerHeight
      const rtl = getComputedStyle(document.documentElement).direction === 'rtl'
      const r = a instanceof HTMLElement ? a.getBoundingClientRect() : { left: a.x, right: a.x, top: a.y, bottom: a.y }
      const g = a instanceof HTMLElement ? dp(gap) : 0
      const startEdgeLeft = rtl ? r.right - w : r.left
      const endEdgeLeft = rtl ? r.left : r.right - w
      let left = align === 'start' ? startEdgeLeft : endEdgeLeft
      let top = r.bottom + g
      if (top + h > vh - MARGIN && r.top - g - h >= MARGIN) top = r.top - g - h
      left = Math.min(Math.max(MARGIN, left), Math.max(MARGIN, vw - w - MARGIN))
      top = Math.min(Math.max(MARGIN, top), Math.max(MARGIN, vh - h - MARGIN))
      setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }))
    }
    place()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(place)
    ro.observe(el)
    return () => ro.disconnect()
  }, [open, anchorKey, align, gap])

  // Focus in, outside presses close, focus back to the opener on close.
  useLayoutEffect(() => {
    if (!open) return
    const a = anchorRef.current
    const openers = captureOpeners(a instanceof HTMLElement ? a : null)
    if (box.current) registerOverlay(box.current, openers)
    const release = holdFocusLook(liveOpener(openers))
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (a instanceof HTMLElement && a.contains(t)) return
      if (!box.current || box.current.contains(t)) return
      if (!(t instanceof Element && t.closest('button, a[href], [data-focusable], input'))) keepFocusThroughPress(e)
      onCloseRef.current()
    }
    const onResize = () => onCloseRef.current()
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('resize', onResize)
      release()
      restoreFocusToOpeners(openers)
    }
  }, [open, anchorKey])

  const placed = open && pos != null
  useEffect(() => {
    if (!placed || !box.current) return
    const first = box.current.querySelector<HTMLElement>('[data-initial-focus]') ?? focusableIn(box.current)[0]
    if (first) focusFromScript(first)
  }, [placed])

  if (!open || typeof document === 'undefined') return null
  return createPortal(
    <div
      ref={box}
      role={role}
      aria-label={label}
      aria-modal={role === 'dialog' ? false : undefined}
      data-focus-trap
      data-calendar-popup={rest['data-calendar-popup']}
      className={clsx(cal.cal, styles.popover, className)}
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onCloseRef.current()
          return
        }
        if (e.key === 'Tab' && box.current) {
          const items = focusableIn(box.current)
          if (items.length === 0) return
          const first = items[0]
          const last = items[items.length - 1]
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault()
            last.focus()
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault()
            first.focus()
          }
          return
        }
        if (listKeys && box.current) handleListArrowKeys(e, box.current)
      }}
    >
      {children}
    </div>,
    document.body,
  )
}
