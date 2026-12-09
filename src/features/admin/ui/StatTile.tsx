// One solid tile of design D: an icon and a big number on one line, a caption under it; a link to a panel (which flashes when reached), a route, a button, a filter that stays pressed, or a plain figure.
import clsx from 'clsx'
import type { MouseEvent, ReactNode } from 'react'
import { Link } from 'react-router'
import styles from './StatTile.module.css'

export type StatTileProps = {
  /**
   * A tile that counts trouble (errors, failures, disabled, not working, needs attention): red wherever it sits. Every
   * other tile takes its colour from its place in the row (1 blue, 2 purple, 3 olive, 4 slate), the same on every page.
   */
  problem?: boolean
  icon: ReactNode
  value: string
  caption: ReactNode
  title?: string
  /** An anchor on this page (scrolls there smoothly). */
  anchor?: string
  /** A route. */
  to?: string
  /** A button: opens a dialog, or, with `pressed`, filters the page (and shows whether that filter is on). */
  onClick?: () => void
  pressed?: boolean
  /** Marker for tests and pictures (`data-admin-figure`). */
  name: string
}

/** How long the reached panel shows its outline. */
const FLASH_MS = 1400

/** Scrolls to the panel and outlines it for a moment, so the jump is seen even when the panel was already in view. */
function jump(e: MouseEvent<HTMLAnchorElement>, id: string) {
  const el = document.getElementById(id)
  if (!el) return
  e.preventDefault()
  el.scrollIntoView({ block: 'start', behavior: 'smooth' })
  el.removeAttribute('data-admin-flash')
  // a second click restarts the outline
  void el.offsetWidth
  el.setAttribute('data-admin-flash', '')
  window.setTimeout(() => el.removeAttribute('data-admin-flash'), FLASH_MS)
}

/**
 * The corner hint of every tile that does something: down when it acts on this page (a panel to jump to, a filter of
 * the list below), forward for another page or a dialog. A tile that does nothing has none and does not react.
 */
function Go({ down }: { down?: boolean }) {
  return (
    <svg className={styles.go} viewBox="0 0 24 24" aria-hidden="true">
      <path d={down ? 'M12 5v13M6 12l6 6 6-6' : 'M5 12h13M12 6l6 6-6 6'} />
    </svg>
  )
}

export function StatTile({ problem, icon, value, caption, title, anchor, to, onClick, pressed, name }: StatTileProps) {
  const filter = onClick && pressed !== undefined
  const body = (
    <>
      {(anchor || to || onClick) && <Go down={!!anchor || !!filter} />}
      <span className={styles.top}>
        {icon}
        <span className={styles.number} data-tile-number>
          {value}
        </span>
      </span>
      <span className={styles.caption}>{caption}</span>
    </>
  )
  const common = { className: clsx(styles.tile, !anchor && !to && !onClick && styles.still), 'data-problem': problem || undefined, 'data-tip': title, 'data-admin-figure': name }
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
  if (onClick && filter)
    return (
      <button {...common} type="button" aria-pressed={pressed} onClick={onClick} data-focusable>
        {body}
      </button>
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
