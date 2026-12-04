// One solid tile of design D: an icon and a big number on one line, a caption under it; a link to a panel, a route, or a button.
import clsx from 'clsx'
import type { MouseEvent, ReactNode } from 'react'
import { Link } from 'react-router'
import styles from './StatTile.module.css'

export type TileTone = 'blue' | 'purple' | 'red' | 'olive' | 'grey'

export type StatTileProps = {
  tone: TileTone
  icon: ReactNode
  value: string
  caption: ReactNode
  title?: string
  /** An anchor on this page (scrolls there smoothly). */
  anchor?: string
  /** A route. */
  to?: string
  /** A button (opens a dialog...). */
  onClick?: () => void
  /** Marker for tests and pictures (`data-admin-figure`). */
  name: string
}

function jump(e: MouseEvent<HTMLAnchorElement>, id: string) {
  const el = document.getElementById(id)
  if (!el) return
  e.preventDefault()
  el.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

export function StatTile({ tone, icon, value, caption, title, anchor, to, onClick, name }: StatTileProps) {
  const body = (
    <>
      <span className={styles.top}>
        {icon}
        <span className={styles.number} data-tile-number>
          {value}
        </span>
      </span>
      <span className={styles.caption}>{caption}</span>
    </>
  )
  const common = { className: clsx(styles.tile, !anchor && !to && !onClick && styles.still), 'data-tone': tone, title, 'data-admin-figure': name }
  if (anchor)
    return (
      <a {...common} href={`#${anchor}`} onClick={(e) => jump(e, anchor)} data-focusable>
        {body}
      </a>
    )
  if (to)
    return (
      <Link {...common} to={to} data-focusable>
        {body}
      </Link>
    )
  if (onClick)
    return (
      <button {...common} type="button" aria-haspopup="dialog" onClick={onClick} data-focusable>
        {body}
      </button>
    )
  return <div {...common}>{body}</div>
}

/** The row of four tiles under a page's top bar; two, then one per row on narrower pages. */
export function StatTiles({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav className={styles.tiles} aria-label={label} data-admin-status>
      {children}
    </nav>
  )
}

/** A 44dp stroke icon as drawn in design D (paths in a 24 grid). */
export function TileIcon({ children }: { children: ReactNode }) {
  return (
    <svg className={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}
