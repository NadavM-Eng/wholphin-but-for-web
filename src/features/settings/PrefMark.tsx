// The icon after a Settings row's title (board ST-App-Rows): the gold "Set by the administrator" shield or the blue "only on this device" mark, with our own bubble on hover, keyboard focus of the row, and a tap.
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { MaterialIcon } from '../../ui'
import styles from './PrefMark.module.css'

export type PrefMarkKind = 'admin' | 'device'

const EDGE = 8

/**
 * One bubble at a time: the mark that wanted its bubble last shows it (a row keeping keyboard focus must not leave its
 * bubble beside the one being pointed at).
 */
let activeMark: string | null = null
const listeners = new Set<() => void>()
const claim = (id: string) => {
  activeMark = id
  for (const l of listeners) l()
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
const getActive = () => activeMark

/**
 * Owner's answer 8: an icon on each row the administrator set, with "Set by the administrator" in our own bubble
 * (never the browser's title). The icon sits inside the row's button, so it is not a second tab stop: the bubble
 * shows while the row has keyboard focus, and screen readers read the label as part of the row's name. A tap on the
 * icon shows the bubble until the next tap instead of opening the row. The bubble is drawn above the page and kept
 * inside the window: the Settings column clips anything inside it (in Hebrew the bubble grows toward that edge).
 */
export function PrefMark({ kind, at }: { kind: PrefMarkKind; at?: number }) {
  const { t, i18n } = useTranslation()
  const ref = useRef<HTMLSpanElement>(null)
  const bubbleRef = useRef<HTMLSpanElement>(null)
  const [hover, setHover] = useState(false)
  const [rowFocus, setRowFocus] = useState(false)
  const [pinned, setPinned] = useState(false)
  const id = useId()
  const active = useSyncExternalStore(subscribe, getActive, getActive)
  const wanted = hover || rowFocus || pinned
  const shown = wanted && active === id
  // a mark that starts wanting its bubble takes the place of any other
  useEffect(() => {
    if (hover || pinned || rowFocus) claim(id)
  }, [hover, pinned, rowFocus, id])
  const label = t(kind === 'admin' ? 'web_pref_set_by_admin' : 'web_pref_kept_on_device')
  const when = at && at > 1e12 ? new Intl.DateTimeFormat(i18n.language, { month: 'short', day: 'numeric' }).format(at) : null
  const bubble = kind === 'admin' ? (when ? t('web_pref_set_by_admin_on', { p1: when }) : t('web_pref_set_by_admin_tip')) : t('web_pref_device_only_tip')

  // the row's own keyboard focus (the mark is inside the row's button)
  useEffect(() => {
    const row = ref.current?.closest('button, [role="button"]')
    if (!row) return
    const check = () => queueMicrotask(() => setRowFocus(row.matches(':focus-visible')))
    row.addEventListener('focus', check)
    row.addEventListener('blur', check)
    return () => {
      row.removeEventListener('focus', check)
      row.removeEventListener('blur', check)
    }
  }, [])

  useEffect(() => {
    if (!shown) return
    // a pinned bubble closes on the next tap anywhere; any bubble closes when the page scrolls under it
    const close = () => {
      setPinned(false)
      setHover(false)
    }
    const id = window.setTimeout(() => pinned && document.addEventListener('pointerdown', close, { once: true }), 0)
    window.addEventListener('scroll', close, { capture: true, passive: true })
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('pointerdown', close)
      window.removeEventListener('scroll', close, { capture: true })
    }
  }, [shown, pinned])

  // under the icon, starting at its reading-start side, moved back inside the window when it would leave it
  useLayoutEffect(() => {
    const icon = ref.current
    const b = bubbleRef.current
    if (!shown || !icon || !b) return
    const r = icon.getBoundingClientRect()
    const rtl = getComputedStyle(icon).direction === 'rtl'
    const w = b.offsetWidth
    const start = rtl ? r.right - w : r.left
    b.style.left = `${Math.max(EDGE, Math.min(start, window.innerWidth - w - EDGE))}px`
    b.style.top = `${r.bottom + 6}px`
  }, [shown, bubble])

  const keep = (e: MouseEvent | PointerEvent) => {
    e.stopPropagation()
    e.preventDefault()
  }

  return (
    <span
      ref={ref}
      className={styles.mark}
      data-pref-mark={kind}
      data-pinned={pinned || undefined}
      onPointerEnter={(e) => e.pointerType !== 'touch' && setHover(true)}
      onPointerLeave={() => setHover(false)}
      onPointerDown={keep}
      onClick={(e) => {
        keep(e)
        setPinned((p) => !p)
      }}
    >
      <MaterialIcon name={kind === 'admin' ? 'admin_panel_settings' : 'devices'} size={16} label={label} />
      {shown &&
        createPortal(
          <span ref={bubbleRef} className={styles.tip} role="tooltip" data-pref-mark-tip={kind}>
            {bubble}
          </span>,
          document.body,
        )}
    </span>
  )
}
