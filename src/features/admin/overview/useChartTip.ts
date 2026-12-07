// The hover value of a chart: the first show waits the app's hover delay, then the tip follows the mouse from point to point once the pointer rests on a point for a moment (SETTLE_MS, so a quick sweep does not rewrite it every frame; the last point always wins); keyboard focus and a tap show it at once; leaving hides it after a short grace so it does not flicker between points.
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { HOVER_INTENT_MS, isHoverPointer } from '../../common/hoverIntent'
import { SETTLE_MS } from '../ui/settle'

/** Grace before a tip hides when the pointer leaves a point (a gap between two dots). */
const HIDE_MS = 150

export interface ChartTipState<K> {
  key: K
  /** Where the tip points, in px inside the chart's box. */
  x: number
  y: number
}

export interface ChartTip<K> {
  tip: ChartTipState<K> | null
  /** The pointer is over `key` at (x, y), or over nothing (null). Touch does not hover: use `tap`. */
  pointer: (e: ReactPointerEvent, key: K | null, x: number, y: number) => void
  /** A tap shows the point's tip, a second tap on it hides it. */
  tap: (key: K, x: number, y: number) => void
  /** Keyboard: show at once. */
  show: (key: K, x: number, y: number) => void
  hide: () => void
}

export function useChartTip<K>(): ChartTip<K> {
  const [tip, setTip] = useState<ChartTipState<K> | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const shown = useRef(false)
  useEffect(() => {
    shown.current = tip != null
  }, [tip])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const pointer = useCallback((e: ReactPointerEvent, key: K | null, x: number, y: number) => {
    if (!isHoverPointer(e)) return
    window.clearTimeout(timer.current)
    if (key == null) {
      timer.current = window.setTimeout(() => setTip(null), HIDE_MS)
      return
    }
    // already showing: move to the new point once the pointer has rested on it (coalesces a quick sweep)
    if (shown.current) timer.current = window.setTimeout(() => setTip((cur) => (cur && cur.key === key && cur.x === x && cur.y === y ? cur : { key, x, y })), SETTLE_MS)
    else timer.current = window.setTimeout(() => setTip({ key, x, y }), HOVER_INTENT_MS)
  }, [])
  const tap = useCallback((key: K, x: number, y: number) => {
    window.clearTimeout(timer.current)
    setTip((cur) => (cur && cur.key === key ? null : { key, x, y }))
  }, [])
  const show = useCallback((key: K, x: number, y: number) => {
    window.clearTimeout(timer.current)
    setTip({ key, x, y })
  }, [])
  const hide = useCallback(() => {
    window.clearTimeout(timer.current)
    setTip(null)
  }, [])
  return { tip, pointer, tap, show, hide }
}
