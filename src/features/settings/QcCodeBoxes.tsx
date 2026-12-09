// A Quick Connect code shown, not typed: six boxes in groups of three, always left to right (designer, boards QC-States and QC-Scan); dimmed and struck through once the code ran out.
import clsx from 'clsx'
import styles from './QcCodeField.module.css'

export type QcCodeBoxesProps = {
  code: string
  /** The code ran out (designer, QC-States 3). */
  spent?: boolean
  className?: string
  /** For tests and the screenshot scenes: the element whose text is the code. */
  testId?: string
}

/** The digits read as one code to screen readers ("6 7 3 2 8 5"), not as six boxes. */
export function QcCodeBoxes({ code, spent = false, className, testId }: QcCodeBoxesProps) {
  return (
    <div className={clsx(styles.row, className)} dir="ltr">
      <div className={clsx(styles.slots, spent && styles.spent)} role="img" aria-label={code.split('').join(' ')} data-testid={testId}>
        {code.split('').map((d, i) => (
          <span key={i} className={styles.slot}>
            {d}
          </span>
        ))}
      </div>
    </div>
  )
}
