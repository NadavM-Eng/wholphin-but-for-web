// Our own time field (components sheet K-Controls), never the browser's: type any time ("16:30", "4:30 pm"), or pick from a list of half hours that opens under it with the current time ticked; arrow keys move in the list, Enter takes, Escape closes.
import clsx from 'clsx'
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { menuPositionBelow } from '../../../ui/lib/menuPosition'
import selectStyles from './Select.module.css'
import styles from './TimeField.module.css'
import { halfHours, hoursText, parseHours } from './timeText'

export interface TimeFieldProps {
  /** Hours, 0 to 24 (16.5 = 16:30). */
  value: number
  onChange: (hours: number) => void
  label: string
  invalid?: boolean
  /** Earliest and latest hour the list offers (typing may still give any time). */
  from?: number
  to?: number
  name?: string
}

export function TimeField({ value, onChange, label, invalid, from = 0, to = 24, name }: TimeFieldProps) {
  const id = useId()
  const [text, setText] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [lit, setLit] = useState<number | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const field = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const steps = halfHours(from, to)
  const shown = text ?? hoursText(value)
  const typed = text == null ? value : parseHours(text)
  const bad = invalid || (text != null && typed == null)

  const commit = () => {
    if (text == null) return
    const v = parseHours(text)
    if (v != null) onChange(v)
    setText(null)
  }
  const close = () => {
    setOpen(false)
    setPos(null)
    setLit(null)
  }

  useLayoutEffect(() => {
    if (!open) return
    const f = field.current
    const l = list.current
    if (f && l) setPos(menuPositionBelow(f, { width: Math.max(f.offsetWidth, l.offsetWidth), height: l.offsetHeight }))
  }, [open])
  // the current time in view when the list opens
  useEffect(() => {
    if (open && pos) list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'center' })
  }, [open, pos])
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (list.current?.contains(e.target as Node) || field.current?.contains(e.target as Node)) return
      commit()
      close()
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  })

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      if (!open) return setOpen(true)
      const at = lit ?? Math.max(0, steps.findIndex((h) => h >= value))
      const next = Math.min(steps.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))
      setLit(next)
      list.current?.children[next]?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (open && lit != null) {
        onChange(steps[lit])
        setText(null)
      } else commit()
      close()
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      setText(null)
      close()
    }
  }

  return (
    <span className={styles.wrap}>
      <input
        ref={field}
        id={id}
        className={clsx(styles.input, bad && styles.bad)}
        value={shown}
        aria-label={label}
        aria-invalid={bad || undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        role="combobox"
        inputMode="numeric"
        autoComplete="off"
        name={name}
        onChange={(e) => {
          setText(e.target.value)
          if (!open) setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => {
          // a click in the list keeps the list; anything else takes what was typed
          if (!open) commit()
        }}
        onKeyDown={onKey}
        data-focusable
        data-admin-time={name}
      />
      <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v4l3 2" />
      </svg>
      {open &&
        createPortal(
          <ul
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            className={clsx(selectStyles.menu, styles.list)}
            style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}
          >
            {steps.map((h, i) => (
              <li
                key={h}
                role="option"
                aria-selected={h === value}
                className={clsx(styles.option, i === lit && styles.lit)}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(h)
                  setText(null)
                  close()
                }}
                data-admin-time-option={hoursText(h)}
              >
                <span className={styles.tick} aria-hidden="true">
                  {h === value && (
                    <svg viewBox="0 0 24 24">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </span>
                {hoursText(h)}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </span>
  )
}
