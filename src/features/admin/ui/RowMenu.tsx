// A row's actions as a menu (components sheet K-Popups): the ⋮ "more" button at the end of a row (always shown on touch) and the same items on a right-click, with their shortcuts; arrow keys move, Enter chooses, Escape closes and gives focus back; danger items are red and last, after a line.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { menuPositionBelow, MENU_EDGE_MARGIN } from '../../../ui/lib/menuPosition'
import { useCloseOnBack } from '../../../ui/lib/useCloseOnBack'
import { LineIcon, type LineIconName } from './LineIcon'
import styles from './RowMenu.module.css'

export interface RowMenuItem {
  id: string
  label: string
  icon?: LineIconName
  /** Shown in the right-click menu (the row takes the key too, see `rowMenuKeys`). */
  shortcut?: string
  danger?: boolean
  /** Shown greyed with its reason at the end ("built in") and cannot be chosen. */
  disabled?: boolean
  reason?: string
  run: () => void
}

/** Danger items go last, after the others. */
export function orderItems(items: readonly RowMenuItem[]): RowMenuItem[] {
  return [...items.filter((i) => !i.danger), ...items.filter((i) => i.danger)]
}

type Where = { anchor: HTMLElement } | { x: number; y: number; back: HTMLElement | null }

function MenuPopup({ items, label, where, shortcuts, onClose }: { items: readonly RowMenuItem[]; label: string; where: Where; shortcuts: boolean; onClose: (refocus: boolean) => void }) {
  const menu = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const list = orderItems(items)
  useCloseOnBack(true, () => onClose(true))

  useLayoutEffect(() => {
    const m = menu.current
    if (!m) return
    const size = { width: m.offsetWidth, height: m.offsetHeight }
    if ('anchor' in where) return setPos(menuPositionBelow(where.anchor, size))
    const vw = window.innerWidth
    const vh = window.innerHeight
    setPos({
      left: Math.max(MENU_EDGE_MARGIN, Math.min(where.x, vw - size.width - MENU_EDGE_MARGIN)),
      top: Math.max(MENU_EDGE_MARGIN, Math.min(where.y, vh - size.height - MENU_EDGE_MARGIN)),
    })
  }, [where])

  useEffect(() => {
    if (pos) menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true })
  }, [pos])

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (menu.current?.contains(e.target as Node)) return
      if ('anchor' in where && where.anchor.contains(e.target as Node)) return
      onClose(false)
    }
    const away = () => onClose(false)
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('resize', away)
    window.addEventListener('scroll', away, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('resize', away)
      window.removeEventListener('scroll', away, true)
    }
  }, [where, onClose])

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLElement)
    const go = (i: number) => items[(i + items.length) % items.length]?.focus()
    if (e.key === 'Escape') onClose(true)
    else if (e.key === 'Tab') return onClose(false)
    else if (e.key === 'ArrowDown') go(at + 1)
    else if (e.key === 'ArrowUp') go(at - 1)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(items.length - 1)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      /* stay in the menu */
    } else return
    e.preventDefault()
    e.stopPropagation()
  }

  const firstDanger = list.findIndex((i) => i.danger)
  return createPortal(
    <div
      ref={menu}
      role="menu"
      aria-label={label}
      className={styles.menu}
      style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}
      onKeyDown={onKey}
      onContextMenu={(e) => e.preventDefault()}
      data-admin-row-menu={shortcuts ? 'context' : 'more'}
    >
      {list.map((item, i) => (
        <div key={item.id} className={styles.group}>
          {i === firstDanger && i > 0 && <div className={styles.line} role="separator" />}
          <button
            type="button"
            role="menuitem"
            className={styles.item}
            data-danger={item.danger || undefined}
            aria-disabled={item.disabled || undefined}
            onClick={() => {
              if (item.disabled) return
              onClose(false)
              item.run()
            }}
            data-admin-row-menu-item={item.id}
          >
            {!shortcuts && <span className={styles.icon}>{item.icon && <LineIcon name={item.icon} size={16} />}</span>}
            <span className={styles.label} dir="auto">
              {item.label}
            </span>
            {item.disabled && item.reason && <span className={styles.key}>{item.reason}</span>}
            {shortcuts && item.shortcut && !item.disabled && (
              <kbd className={styles.key} aria-hidden="true">
                {item.shortcut}
              </kbd>
            )}
          </button>
        </div>
      ))}
    </div>,
    document.body,
  )
}

/** The ⋮ button that opens the row's menu. */
/** `card`: the phone card's copy of a row's ⋮ (DataTable), marked apart so the table's own stays the one tests find. */
export function RowMenu({ items, label, card }: { items: readonly RowMenuItem[]; label: string; card?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  if (items.length === 0) return null
  return (
    <>
      <button
        type="button"
        className={styles.more}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={anchor != null}
        data-tip={label}
        data-open={anchor != null || undefined}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        data-focusable
        data-admin-row-more={card ? undefined : true}
        data-admin-card-more={card || undefined}
      >
        <LineIcon name="more" size={20} />
      </button>
      {anchor && (
        <MenuPopup
          items={items}
          label={label}
          where={{ anchor }}
          shortcuts={false}
          onClose={(refocus) => {
            setAnchor(null)
            if (refocus) anchor.focus()
          }}
        />
      )}
    </>
  )
}

/** The same items on a right-click (or the Menu key) anywhere on the row, at the pointer. */
export function useRowContextMenu(label: string) {
  const [state, setState] = useState<{ items: readonly RowMenuItem[]; x: number; y: number; back: HTMLElement | null } | null>(null)
  const open = (e: MouseEvent<HTMLElement>, items: readonly RowMenuItem[]) => {
    // a right-click in a text field keeps the browser's own menu (copy, paste)
    if (items.length === 0 || (e.target as Element).closest('input, textarea')) return
    e.preventDefault()
    const r = e.currentTarget.getBoundingClientRect()
    // the Menu key reports no pointer position: open at the row's start
    const keyboard = e.clientX === 0 && e.clientY === 0
    setState({ items, x: keyboard ? r.left + 16 : e.clientX, y: keyboard ? r.bottom : e.clientY, back: document.activeElement as HTMLElement | null })
  }
  const menu = state && (
    <MenuPopup
      items={state.items}
      label={label}
      where={{ x: state.x, y: state.y, back: state.back }}
      shortcuts
      onClose={(refocus) => {
        if (refocus) state.back?.focus()
        setState(null)
      }}
    />
  )
  return { open, menu }
}

/** The row's own keys for its menu items (F2, Delete, Enter…), when focus is in the row but not in a field. */
export function rowMenuKeys(e: KeyboardEvent<HTMLElement>, items: readonly RowMenuItem[]) {
  if ((e.target as Element).closest('input, textarea, select, [role="menu"]') || e.altKey || e.ctrlKey || e.metaKey) return
  const keyName = e.key === 'Delete' ? 'Del' : e.key
  const item = items.find((i) => i.shortcut === keyName && (keyName !== 'Enter' || e.target === e.currentTarget))
  if (!item) return
  e.preventDefault()
  item.run()
}
