// A log row's details (board S-Devices-Playback): opened by a click on the row or Enter, under the row on the raised surface: when, what the server says, the address, the log type and severity, and Copy details; Escape or × closes it and gives focus back to the row.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { menuPositionBelow } from '../../../ui/lib/menuPosition'
import { AdminButton } from '../ui/AdminButton'
import { LineIcon } from '../ui/LineIcon'
import { notice } from '../ui/notices'
import { addressIn, type ActivityEvent } from './activityModel'
import styles from './LogDetails.module.css'

export function LogDetails({ event, title, anchor, onClose }: { event: ActivityEvent; title: string; anchor: HTMLElement; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const b = box.current
    if (!b) return
    const p = menuPositionBelow(anchor, { width: b.offsetWidth, height: b.offsetHeight })
    // under the row, from its start (the row is wide: centred on the start part)
    setPos({ left: Math.max(8, Math.min(p.left + 60, window.innerWidth - b.offsetWidth - 8)), top: p.top })
  }, [anchor])
  useEffect(() => {
    if (pos) box.current?.focus({ preventScroll: true })
  }, [pos])
  useEffect(() => {
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !anchor.contains(e.target as Node) && onClose()
    const away = () => onClose()
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('scroll', away, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('scroll', away, true)
    }
  }, [anchor, onClose])

  const when = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(new Date(event.at))
  const says = event.kind === 'play' ? null : (event.text ?? null)
  const address = addressIn(event.note)
  const type = [event.type, event.severity].filter(Boolean).join(' · ')
  const rows: [string, string][] = [
    [t('web_admin_devices_detail_when'), when],
    ...(says ? [[t('web_admin_devices_detail_says'), `“${says}”`] as [string, string]] : []),
    ...(event.note && event.note !== address && !address ? [[t('web_admin_devices_detail_note'), event.note] as [string, string]] : []),
    ...(address ? [[t('web_admin_devices_detail_address'), address] as [string, string]] : []),
    ...(type ? [[t('web_admin_devices_detail_type'), type] as [string, string]] : []),
  ]
  const copy = () =>
    void navigator.clipboard.writeText([title, ...rows.map(([k, v]) => `${k}: ${v}`)].join('\n')).then(
      () => notice(t('web_admin_devices_detail_copied')),
      () => notice(t('web_admin_server_copy_failed'), { kind: 'error' }),
    )

  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      className={styles.box}
      style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onClose()
          anchor.focus()
        }
      }}
      data-admin-log-details
    >
      <div className={styles.head}>
        <span className={styles.title}>{title}</span>
        <button type="button" className={styles.close} aria-label={t('web_admin_close')} onClick={onClose}>
          <LineIcon name="close" size={18} />
        </button>
      </div>
      <dl className={styles.rows}>
        {rows.map(([k, v]) => (
          <div key={k} className={styles.row}>
            <dt>{k}</dt>
            <dd dir="auto">{v}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.actions}>
        <AdminButton kind="text" onClick={copy} data-admin-log-copy>
          <LineIcon name="copy" />
          {t('web_admin_devices_detail_copy')}
        </AdminButton>
      </div>
    </div>,
    document.body,
  )
}
