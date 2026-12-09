// The Calendar's modal: a centred square dialog on wide screens and a bottom sheet with a grab bar on phones, on top of the app's Dialog (focus trap, Escape, Back, focus return).
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { Dialog } from '../../ui'
import cal from './calendar.module.css'
import styles from './CalModal.module.css'

export type CalModalProps = {
  open: boolean
  onClose: () => void
  label: string
  /** Phone: a bottom sheet. */
  sheet: boolean
  /** Width of the centred dialog in dp (the details dialog: 720). */
  width?: number
  className?: string
  children: ReactNode
  'data-calendar-popup'?: string
}

export function CalModal({ open, onClose, label, sheet, width = 720, className, children, ...rest }: CalModalProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      label={label}
      variant="basic"
      elevation={1}
      // the calendar draws its own phone sheet (with a grab bar)
      phoneSheet={false}
      className={clsx(cal.cal, styles.modal, sheet ? styles.sheet : styles.centred, className)}
      style={sheet ? undefined : { width: `${width / 16}rem` }}
    >
      <div data-calendar-popup={rest['data-calendar-popup']}>
        {sheet && <span className={styles.grab} aria-hidden />}
        {children}
      </div>
    </Dialog>
  )
}
