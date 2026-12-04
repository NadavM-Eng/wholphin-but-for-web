// Hover, keyboard and tap reading for a chart made of a short list of parts (donut slices, library bars): the part under the pointer, the arrow keys, Home and End.
import { useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { useChartTip } from './useChartTip'

/** `partAt` names the part under a point inside the chart's box (or null); `anchor` is where its tip points. */
export function useListTip(count: number, partAt: (x: number, y: number, target: EventTarget | null) => number | null, anchor: (i: number) => { x: number; y: number }) {
  const tips = useChartTip<number>()
  const [cursor, setCursor] = useState<number | null>(null)
  const local = (e: PointerEvent) => {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top }
  }
  const showAt = (i: number) => {
    const a = anchor(i)
    tips.show(i, a.x, a.y)
  }
  const handlers = {
    onPointerMove: (e: PointerEvent) => {
      const p = local(e)
      const i = partAt(p.x, p.y, e.target)
      const a = i == null ? { x: 0, y: 0 } : anchor(i)
      tips.pointer(e, i, a.x, a.y)
    },
    onPointerLeave: (e: PointerEvent) => tips.pointer(e, null, 0, 0),
    onPointerUp: (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return
      const p = local(e)
      const i = partAt(p.x, p.y, e.target)
      if (i == null) return
      const a = anchor(i)
      tips.tap(i, a.x, a.y)
    },
    onFocus: (e: FocusEvent<HTMLElement>) => {
      if (!e.currentTarget.matches(':focus-visible') || count === 0) return
      const i = cursor ?? 0
      setCursor(i)
      showAt(i)
    },
    onBlur: () => tips.hide(),
    onKeyDown: (e: KeyboardEvent) => {
      if (count === 0) return
      const cur = cursor ?? 0
      const back = e.key === 'ArrowUp' || e.key === 'ArrowLeft'
      const fwd = e.key === 'ArrowDown' || e.key === 'ArrowRight'
      const next = back ? cur - 1 : fwd ? cur + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? count - 1 : null
      if (next != null) {
        e.preventDefault()
        e.stopPropagation()
        const i = Math.max(0, Math.min(count - 1, next))
        setCursor(i)
        showAt(i)
      } else if (e.key === 'Escape' && tips.tip) {
        e.preventDefault()
        e.stopPropagation()
        tips.hide()
      }
    },
  }
  return { tip: tips.tip, handlers }
}
