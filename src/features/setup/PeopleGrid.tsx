// The grid of circles on "Who's watching?": as many columns as fit (at most --cols-max), centred, with the password panel opening under the chosen circle's row and its notch pointing at that circle.
import clsx from 'clsx'
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react'
import styles from './PeopleGrid.module.css'
import { panelSlot } from './signInPeople'

export type PeopleGridProps = {
  /** The circles, each with a key. */
  cells: ReactElement[]
  /** Index in `cells` of the circle whose panel is open. */
  selected: number | null
  /** The panel's content (PasswordPanel); shown only with `selected`. */
  panel: ReactNode
  /** Few people: the big circles (board SI-Desktop-3). */
  few: boolean
}

export function PeopleGrid({ cells, selected, panel, few }: PeopleGridProps) {
  const grid = useRef<HTMLDivElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(0)
  const [boxWidth, setBoxWidth] = useState(0)

  // How many circles fit across: measured, because the circle size follows the interface scale and the window.
  useLayoutEffect(() => {
    const el = grid.current
    const box = el?.parentElement
    if (!el || !box) return
    const measure = () => {
      const cs = getComputedStyle(el)
      const tile = el.querySelector<HTMLElement>('[data-person-circle]')?.offsetWidth ?? 0
      const gap = parseFloat(cs.columnGap) || 0
      const max = parseInt(cs.getPropertyValue('--cols-max'), 10) || 8
      const bs = getComputedStyle(box)
      const width = box.clientWidth - (parseFloat(bs.paddingLeft) || 0) - (parseFloat(bs.paddingRight) || 0)
      const across = tile > 0 ? Math.floor((width + gap) / (tile + gap)) : max
      setFit(Math.max(1, Math.min(max, across)))
      setBoxWidth(width)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [few])

  const columns = Math.max(1, Math.min(fit || cells.length, cells.length))
  const open = selected != null && selected >= 0 && selected < cells.length && panel != null
  const slot = open ? panelSlot(selected, columns, cells.length) : -1

  // The notch points at the chosen circle: measured after layout (left/right come from real positions, so a
  // physical `left` is right in both directions).
  useLayoutEffect(() => {
    const w = wrap.current
    if (!open || !w) return
    const circle = grid.current?.children[selected]?.querySelector('[data-card-surface]')
    if (!circle) return
    const c = circle.getBoundingClientRect()
    const p = w.getBoundingClientRect()
    w.style.setProperty('--nx', `${c.left + c.width / 2 - p.left}px`)
  })

  // the panel always comes after the chosen circle's row, so that circle keeps its index among the children
  const panelRow = (
    <div key="__panel" ref={wrap} className={styles.panel} data-panel-row>
      {panel}
    </div>
  )
  const items: ReactNode[] = open ? [...cells.slice(0, slot), panelRow, ...cells.slice(slot)] : cells
  return (
    <div
      ref={grid}
      className={clsx(styles.grid, few && styles.few)}
      style={fit ? ({ gridTemplateColumns: `repeat(${columns}, var(--tile))`, '--box-w': `${boxWidth}px` } as CSSProperties) : undefined}
      data-focus-group
      data-people-grid
      data-columns={columns}
    >
      {items}
    </div>
  )
}
