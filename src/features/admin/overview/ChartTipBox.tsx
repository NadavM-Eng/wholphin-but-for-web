// The small box that shows a chart point's value: above the point (below when there is no room), kept inside the chart's edges, announced to screen readers.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import styles from './Dash.module.css'

export function ChartTipBox({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    const left = Math.max(0, Math.min(x - w / 2, width - w))
    const top = y - h - 10 >= 0 ? y - h - 10 : y + 14
    setPos({ left, top })
  }, [x, y, width, children])
  return (
    <div ref={ref} className={styles.tip} style={pos ? { insetInlineStart: 0, transform: `translate(${pos.left}px, ${pos.top}px)` } : { visibility: 'hidden' }} role="status" data-admin-chart-tip>
      {children}
    </div>
  )
}
