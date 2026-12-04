// Hover, keyboard and tap reading for a chart with one value per day along the x axis: the nearest day to the pointer, the arrow keys, Home and End.
import { useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { useChartTip } from './useChartTip'

export function useDayTip(count: number, xOf: (i: number) => number, yOf: (i: number) => number, start: number) {
  const tips = useChartTip<number>()
  const [cursor, setCursor] = useState<number | null>(null)
  const nearest = (x: number) => {
    let best = 0
    for (let i = 1; i < count; i++) if (Math.abs(xOf(i) - x) < Math.abs(xOf(best) - x)) best = i
    return best
  }
  const local = (e: PointerEvent) => e.clientX - (e.currentTarget as HTMLElement).getBoundingClientRect().left
  const showAt = (i: number) => tips.show(i, xOf(i), yOf(i))
  const handlers = {
    onPointerMove: (e: PointerEvent) => {
      if (count === 0) return
      const i = nearest(local(e))
      tips.pointer(e, i, xOf(i), yOf(i))
    },
    onPointerLeave: (e: PointerEvent) => tips.pointer(e, null, 0, 0),
    onPointerUp: (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || count === 0) return
      const i = nearest(local(e))
      tips.tap(i, xOf(i), yOf(i))
    },
    onFocus: (e: FocusEvent<HTMLElement>) => {
      if (!e.currentTarget.matches(':focus-visible') || count === 0) return
      const i = cursor ?? start
      setCursor(i)
      showAt(i)
    },
    onBlur: () => tips.hide(),
    onKeyDown: (e: KeyboardEvent) => {
      if (count === 0) return
      const cur = cursor ?? start
      const next = e.key === 'ArrowLeft' ? cur - 1 : e.key === 'ArrowRight' ? cur + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? count - 1 : null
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
