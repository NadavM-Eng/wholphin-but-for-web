// A sticky bar at the end of a draft page (design D, K-Tables' three states): "N changes are not saved yet · what changed", Discard and Save; while saving a spinner and both buttons wait; after a failed save the reason in red and Try again; hidden when nothing changed. It also asks before leaving the page with changes.
import { useEffect, useRef, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type { Blocker } from 'react-router'
import { AdminConfirm } from './AdminConfirm'
import { AdminButton } from './AdminButton'
import styles from './SaveBar.module.css'

export type SaveBarProps = {
  dirty: boolean
  /** Number of changed fields; when omitted the summary is a generic sentence. */
  changeCount?: number
  /** Short names of what changed ("streaming limit", "Live TV access"), shown after the count. */
  names?: readonly string[]
  /** Save cannot be pressed now (a value is invalid, or a save runs): both buttons wait, faded. */
  saving?: boolean
  /** A save is running: the spinner, "Saving N changes…", and Save shows its own spinner (K-Tables "saving"). */
  busy?: boolean
  /** The last save failed: the server's reason (may be empty). The changes stay; Save becomes Try again. */
  error?: string | null
  /** The main button's word when it does not save at once ("Review changes", board N-Network). */
  saveLabel?: string
  /** Fields whose values Save cannot accept (S-Devices-Playback): "N fields need fixing before you can save", Save waits. */
  invalidCount?: number
  onSave: () => void
  onDiscard: () => void
  /** The draft's router blocker: leaving the page with changes asks first. */
  blocker?: Blocker
}

export function SaveBar({ dirty, changeCount, names, saving = false, busy = false, error, invalidCount = 0, saveLabel, onSave, onDiscard, blocker }: SaveBarProps) {
  const { t } = useTranslation()
  const list = [...new Set(names ?? [])]
  const failed = error != null && !busy
  const invalid = invalidCount > 0 && !busy && !failed
  const barRef = useRef<HTMLDivElement>(null)
  useKeepFocusAboveBar(barRef, dirty)
  return (
    <>
      {dirty && (
        <div
          ref={barRef}
          className={styles.bar}
          role="region"
          aria-label={t('web_admin_kit_unsaved_label')}
          data-admin-save-bar
          data-state={busy ? 'saving' : failed || invalid ? 'error' : 'dirty'}
        >
          {busy ? (
            <svg className={styles.spinner} viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M21 12a9 9 0 0 0-9-9" />
            </svg>
          ) : failed || invalid ? (
            <svg className={styles.errIcon} viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M9 9l6 6M15 9l-6 6" />
            </svg>
          ) : (
            <span className={styles.dot} aria-hidden="true" />
          )}
          <span className={styles.summary} aria-live="polite">
            {busy ? (
              <span className={styles.count}>
                {changeCount === undefined ? t('web_admin_kit_saving_generic') : t('web_admin_kit_saving', { count: changeCount })}
              </span>
            ) : invalid ? (
              <>
                <span className={styles.failed}>{t('web_admin_kit_fields_need_fixing', { count: invalidCount })}</span>
                <span className={styles.names}> {t('web_admin_kit_fields_need_fixing_tail')}</span>
              </>
            ) : failed ? (
              <>
                <span className={styles.failed}>{t('web_admin_kit_save_error_title')}</span>
                <span className={styles.names}>
                  {' · '}
                  {error ? `${error} ` : ''}
                  {t('web_admin_kit_save_error_kept')}
                </span>
              </>
            ) : (
              <>
                <span className={styles.count}>
                  {changeCount === undefined ? t('web_admin_kit_unsaved_generic') : t('web_admin_kit_unsaved_count', { count: changeCount })}
                </span>
                {list.length > 0 && <span className={styles.names}> · {list.join(', ')}</span>}
              </>
            )}
          </span>
          <div className={styles.buttons}>
            <AdminButton kind="text" disabled={saving || busy} onClick={onDiscard} data-admin-discard>
              {t('web_admin_kit_discard')}
            </AdminButton>
            <AdminButton kind="primary" disabled={(saving || invalid) && !busy} loading={busy} onClick={onSave} data-admin-save>
              {busy ? t('web_admin_kit_saving_button') : failed ? t('web_admin_kit_try_again') : (saveLabel ?? t('web_admin_kit_save'))}
            </AdminButton>
          </div>
        </div>
      )}
      {blocker && (
        <AdminConfirm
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
