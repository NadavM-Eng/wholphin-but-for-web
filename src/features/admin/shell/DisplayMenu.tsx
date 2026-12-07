// The small "Display" menu at the end of every admin top bar: display choices saved per user (now one, lines between rows for more contrast), as a checkable item in the app's menu look.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { menuPositionBelow } from '../../../ui/lib/menuPosition'
import { useCloseOnBack } from '../../../ui/lib/useCloseOnBack'
import { AdminButton } from '../ui/AdminButton'
import { LineIcon } from '../ui/LineIcon'
import styles from './DisplayMenu.module.css'
import { useAdminDisplay } from './displayStore'

export function DisplayMenu() {
  const { t } = useTranslation()
  const id = useId()
  const [display, change] = useAdminDisplay()
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const anchor = useRef<HTMLElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  const close = (refocus = true) => {
    setOpen(false)
    setPos(null)
    if (refocus) anchor.current?.focus()
  }
  useCloseOnBack(open, () => close())

  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const a = anchor.current
      const m = menu.current
      if (a && m) setPos(menuPositionBelow(a, { width: m.offsetWidth, height: m.offsetHeight }))
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  useEffect(() => {
    if (open && pos) menu.current?.querySelector<HTMLElement>('[role="menuitemcheckbox"]')?.focus({ preventScroll: true })
  }, [open, pos])

  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      const target = e.target as Node
      if (menu.current?.contains(target) || anchor.current?.contains(target)) return
      setOpen(false)
      setPos(null)
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [open])

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close()
    } else if (e.key === 'Tab') {
      close(false)
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
      // one item: the keys stay in the menu instead of moving the page's focus
      e.preventDefault()
      e.stopPropagation()
    }
  }

  return (
    <>
      <AdminButton
        ref={anchor}
        kind="textMuted"
        icon
        label={t('web_admin_shell_display')}
        title={t('web_admin_shell_display')}
        onClick={() => (open ? close() : setOpen(true))}
        data-admin-action="display"
        data-open={open || undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
      >
        <LineIcon name="display" size={20} />
      </AdminButton>
      {open &&
        createPortal(
          <div
            ref={menu}
            id={`${id}-menu`}
            role="menu"
            aria-label={t('web_admin_shell_display')}
            className={styles.menu}
            style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}
            onKeyDown={onMenuKey}
            data-admin-display-menu
          >
            <div className={styles.heading} aria-hidden="true">
              {t('web_admin_shell_display')}
            </div>
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={display.rowLines}
              className={styles.item}
              onClick={() => change({ rowLines: !display.rowLines })}
              data-admin-display="row-lines"
            >
              <span className={styles.check} aria-hidden="true">
                {display.rowLines && (
                  <svg viewBox="0 0 24 24">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </span>
              <span className={styles.text}>
                <span>{t('web_admin_shell_row_lines')}</span>
                <span className={styles.help}>{t('web_admin_shell_row_lines_help')}</span>
              </span>
            </button>
          </div>,
          document.body,
        )}
    </>
  )
}
