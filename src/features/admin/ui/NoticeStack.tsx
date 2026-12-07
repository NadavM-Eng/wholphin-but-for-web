// The admin pages' notices on screen (K-Popups): bottom centre above the Save bar, newest on top, an icon in the kind's colour, the text, an optional action and ×; the 5 s timer pauses while the pointer or focus is on a notice.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { LineIcon, type LineIconName } from './LineIcon'
import styles from './NoticeStack.module.css'
import { closeNotice, useNotices, type Notice } from './notices'

const ICON: Record<Exclude<Notice['kind'], 'working'>, LineIconName> = { ok: 'ok', info: 'info', warn: 'warn', error: 'error' }

function NoticeItem({ n }: { n: Notice }) {
  const { t } = useTranslation()
  const [held, setHeld] = useState(false)
  const left = useRef(n.closeAfterMs ?? 0)
  useEffect(() => {
    if (n.closeAfterMs == null || held) return
    const started = Date.now()
    const timer = window.setTimeout(() => closeNotice(n.id), left.current)
    return () => {
      window.clearTimeout(timer)
      left.current = Math.max(800, left.current - (Date.now() - started))
    }
  }, [n.id, n.closeAfterMs, held])
  return (
    <div
      className={styles.notice}
      data-kind={n.kind}
      role={n.kind === 'error' ? 'alert' : 'status'}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHeld(false)}
      data-admin-notice={n.kind}
    >
      <span className={styles.icon} aria-hidden="true">
        {n.kind === 'working' ? <span className={styles.spin} /> : <LineIcon name={ICON[n.kind]} size={20} />}
      </span>
      <span className={styles.text} dir="auto">
        {n.text}
      </span>
      {n.action && (
        <button
          type="button"
          className={styles.action}
          onClick={() => {
            closeNotice(n.id)
            n.action?.run()
          }}
          data-admin-notice-action
        >
          {n.action.label}
        </button>
      )}
      <button type="button" className={styles.close} aria-label={t('web_admin_close')} onClick={() => closeNotice(n.id)} data-admin-notice-close>
        <LineIcon name="close" size={18} />
      </button>
    </div>
  )
}

export function NoticeStack() {
  const list = useNotices((s) => s.list)
  if (typeof document === 'undefined') return null
  // in <body> next to the dialogs, so a notice is not hidden under an open dialog's dimmed page
  return createPortal(
    <div className={styles.stack} data-admin-notices>
      {list.map((n) => (
        <NoticeItem key={n.id} n={n} />
      ))}
    </div>,
    document.body,
  )
}
