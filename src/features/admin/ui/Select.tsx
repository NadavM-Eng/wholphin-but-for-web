// The admin panel's one drop-down (owner, 2026-12-05: our own, not the browser's): a trigger with a chevron and a purple outline on hover, focus and while open, and a pop-up list in the app's menu look with a check on the chosen item; keyboard (arrows, Home/End, Page keys, typing to jump, Enter, Escape) and listbox roles.
import clsx from 'clsx'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { moveFocus } from '../../../app/spatialNav'
import { fieldArrowExit } from '../../../ui/lib/fieldArrowExit'
import { menuPositionBelow } from '../../../ui/lib/menuPosition'
import { useCloseOnBack } from '../../../ui/lib/useCloseOnBack'
import styles from './Select.module.css'

/** `hint`: a quiet figure at the option's end in the list (a count). */
export type SelectOption = { value: string; label: string; disabled?: boolean; hint?: string }

export type SelectProps = {
  value: string
  onChange: (value: string) => void
  options: readonly SelectOption[]
  /** Accessible name. */
  label: string
  /** Largest width in px (default 260). */
  width?: number
  disabled?: boolean
  name?: string
  className?: string
  style?: CSSProperties
}

/** Typing within this long builds one search ("ger" finds German); after it a new search starts. */
const TYPEAHEAD_MS = 600

export function Select({ value, onChange, options: given, label, width = 260, disabled, name, className, style }: SelectProps) {
  // a value listed twice (the server's cultures repeat some codes) shows once, the first label wins
  const options = given.filter((o, i) => given.findIndex((x) => x.value === o.value) === i)
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null)
  const typed = useRef({ text: '', at: 0 })
  const selectedIndex = options.findIndex((o) => o.value === value)
  const current = options[selectedIndex]

  const enabledFrom = useCallback(
    (start: number, step: 1 | -1) => {
      for (let i = start; i >= 0 && i < options.length; i += step) if (!options[i]?.disabled) return i
      return -1
    },
    [options],
  )

  const openList = (at?: number) => {
    if (disabled) return
    setActive(at ?? (selectedIndex >= 0 ? selectedIndex : enabledFrom(0, 1)))
    setOpen(true)
  }
  const close = useCallback((refocus = true) => {
    setOpen(false)
    setPos(null)
    if (refocus) trigger.current?.focus()
  }, [setOpen, setPos])
  const choose = (i: number) => {
    const o = options[i]
    if (!o || o.disabled) return
    if (o.value !== value) onChange(o.value)
    close()
  }

  useCloseOnBack(open, () => close())

  // place the list under the trigger (above when there is no room), at least as wide; follow scrolling and resizing
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const t = trigger.current
      const l = list.current
      if (!t || !l) return
      const w = Math.max(t.offsetWidth, l.scrollWidth)
      const p = menuPositionBelow(t, { width: w, height: l.offsetHeight })
      setPos({ left: p.left, top: p.top, width: t.offsetWidth })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  // focus moves into the list once it is placed; the active row stays in view
  useEffect(() => {
    if (open && pos) list.current?.focus({ preventScroll: true })
  }, [open, pos])
  useEffect(() => {
    if (!open || active < 0) return
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  // a press outside closes it without choosing
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      const target = e.target as Node
      if (list.current?.contains(target) || trigger.current?.contains(target)) return
      close(false)
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [open, close])

  /** Typing jumps to the next option whose label starts with what was typed. */
  const typeahead = (key: string, from: number): number | null => {
    if (key.length !== 1 || key === ' ') return null
    const now = Date.now()
    const t = typed.current
    t.text = now - t.at < TYPEAHEAD_MS ? t.text + key.toLocaleLowerCase() : key.toLocaleLowerCase()
    t.at = now
    const n = options.length
    const start = t.text.length > 1 ? from : from + 1
    for (let k = 0; k < n; k++) {
      const i = (((start + k) % n) + n) % n
      const o = options[i]
      if (o && !o.disabled && o.label.toLocaleLowerCase().startsWith(t.text)) return i
    }
    return null
  }

  const onTriggerKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ' || (e.altKey && e.key === 'ArrowDown')) {
      e.preventDefault()
      e.stopPropagation()
      openList()
      return
    }
    const jump = typeahead(e.key, selectedIndex)
    if (jump != null) {
      e.preventDefault()
      openList(jump)
      return
    }
    // Left and Right hand focus back to the app's spatial navigation, as the other fields do
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
    const dir = fieldArrowExit(e.key, { value: '', selectionStart: 0, selectionEnd: 0 }, rtl, e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)
    if ((dir === 'left' || dir === 'right') && moveFocus(dir)) e.preventDefault()
  }

  const onListKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const step = (from: number, d: 1 | -1) => {
      const i = enabledFrom(from + d, d)
      return i < 0 ? from : i
    }
    let next: number | null = null
    switch (e.key) {
      case 'ArrowDown':
        next = step(active, 1)
        break
      case 'ArrowUp':
        next = step(active, -1)
        break
      case 'Home':
        next = enabledFrom(0, 1)
        break
      case 'End':
        next = enabledFrom(options.length - 1, -1)
        break
      case 'PageDown':
        next = enabledFrom(Math.min(options.length - 1, active + 10), -1)
        break
      case 'PageUp':
        next = enabledFrom(Math.max(0, active - 10), 1)
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        e.stopPropagation()
        choose(active)
        return
      case 'Escape':
        e.preventDefault()
        e.stopPropagation()
        close()
        return
      case 'Tab':
        close(false)
        return
      default:
        next = typeahead(e.key, active)
    }
    if (next != null) {
      e.preventDefault()
      e.stopPropagation()
      setActive(next)
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-label={label}
        aria-disabled={disabled || undefined}
        disabled={disabled}
        name={name}
        value={value}
        data-focusable
        data-admin-select={name}
        className={clsx(styles.select, open && styles.open, className)}
        style={{ maxWidth: width, ...style }}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onTriggerKey}
      >
        <span className={styles.value} dir="auto">
          {current?.label ?? ''}
        </span>
        <svg className={styles.chevron} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 10l5 5 5-5" />
        </svg>
      </button>
      {open &&
        createPortal(
          <ul
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            aria-activedescendant={active >= 0 ? `${id}-o${active}` : undefined}
            tabIndex={-1}
            className={styles.menu}
            style={pos ? { left: pos.left, top: pos.top, minWidth: pos.width } : { visibility: 'hidden', left: 0, top: 0 }}
            onKeyDown={onListKey}
            data-admin-select-list
          >
            {options.map((o, i) => (
              <li
                key={o.value}
                id={`${id}-o${i}`}
                role="option"
                aria-selected={i === selectedIndex}
                aria-disabled={o.disabled || undefined}
                data-index={i}
                data-active={i === active || undefined}
                className={styles.option}
                onPointerMove={() => !o.disabled && i !== active && setActive(i)}
                onClick={() => choose(i)}
              >
                <span className={styles.check} aria-hidden="true">
                  {i === selectedIndex && (
                    <svg viewBox="0 0 24 24">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </span>
                <span dir="auto" className={styles.optionLabel}>
                  {o.label}
                </span>
                {o.hint && <span className={styles.hint}>{o.hint}</span>}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </>
  )
}
