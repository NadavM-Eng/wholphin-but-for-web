// A sticky bar at the end of a draft page (design D): "N changes are not saved yet · what changed", Discard and Save; hidden when nothing changed. It also asks before leaving the page with changes.
import { useEffect, useRef, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type { Blocker } from 'react-router'
import { ConfirmDialog } from '../../../ui/overlays/ConfirmDialog'
import { AdminButton } from './AdminButton'
import styles from './SaveBar.module.css'

export type SaveBarProps = {
  dirty: boolean
  /** Number of changed fields; when omitted the summary is a generic sentence. */
  changeCount?: number
  /** Short names of what changed ("streaming limit", "Live TV access"), shown after the count. */
  names?: readonly string[]
  saving?: boolean
  onSave: () => void
  onDiscard: () => void
  /** The draft's router blocker: leaving the page with changes asks first. */
  blocker?: Blocker
}

export function SaveBar({ dirty, changeCount, names, saving = false, onSave, onDiscard, blocker }: SaveBarProps) {
  const { t } = useTranslation()
  const list = [...new Set(names ?? [])]
  const barRef = useRef<HTMLDivElement>(null)
  useKeepFocusAboveBar(barRef, dirty)
  return (
    <>
      {dirty && (
        <div ref={barRef} className={styles.bar} role="region" aria-label={t('web_admin_kit_unsaved_label')} data-admin-save-bar>
          <span className={styles.dot} aria-hidden="true" />
          <span className={styles.summary} aria-live="polite">
            <span className={styles.count}>
              {changeCount === undefined ? t('web_admin_kit_unsaved_generic') : t('web_admin_kit_unsaved_count', { count: changeCount })}
            </span>
            {list.length > 0 && <span className={styles.names}> · {list.join(', ')}</span>}
          </span>
          <div className={styles.buttons}>
            <AdminButton kind="text" disabled={saving} onClick={onDiscard} data-admin-discard>
              {t('web_admin_kit_discard')}
            </AdminButton>
            <AdminButton kind="primary" disabled={saving} onClick={onSave} data-admin-save>
              {t('web_admin_kit_save')}
            </AdminButton>
          </div>
        </div>
      )}
      {blocker && (
        <ConfirmDialog
          open={blocker.state === 'blocked'}
          tone="danger"
          title={t('web_admin_kit_leave_title')}
          body={t('web_admin_kit_leave_body')}
          cancelLabel={t('web_admin_kit_stay')}
          confirmLabel={t('web_admin_kit_leave_confirm')}
          onCancel={() => blocker.reset?.()}
          onConfirm={() => blocker.proceed?.()}
        />
      )}
    </>
  )
}

/**
 * The bar floats over the bottom of the window while the page scrolls: when it appears, and whenever focus moves, the
 * page scrolls just enough that the field being edited stays above it (on a phone too).
 */
function useKeepFocusAboveBar(barRef: RefObject<HTMLDivElement | null>, active: boolean) {
  useEffect(() => {
    if (!active) return
    const lift = () => {
      const bar = barRef.current
      const el = document.activeElement
      if (!bar || !(el instanceof HTMLElement) || bar.contains(el) || el === document.body) return
      const gap = el.getBoundingClientRect().bottom - bar.getBoundingClientRect().top + 12
      if (gap > 0) window.scrollBy({ top: gap })
    }
    const frame = requestAnimationFrame(lift)
    document.addEventListener('focusin', lift)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('focusin', lift)
    }
  }, [barRef, active])
}
