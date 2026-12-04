// A thin progress bar with two layers: the user's progress on top, the transcoding progress (golden) underneath; 4px or 6px high, accent or error colour.
import styles from './ProgressBar2.module.css'

export type ProgressBar2Props = {
  /** The user's position, 0 to 100. */
  value: number
  /** How far the server has converted, 0 to 100; draws the golden layer. Omit for a plain bar. */
  transcoded?: number
  /** Accessible name, already translated. */
  label: string
  /** Human readable value for screen readers, e.g. "16:20 of 42:00". */
  valueText?: string
  /** Height in dp: 6 (default, lists) or 4 (a playing session). */
  size?: 4 | 6
  /** 'error': the filled part in the error colour (a nearly full volume). */
  tone?: 'accent' | 'error'
  className?: string
}

export function clampPercent(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.min(100, Math.max(0, n))
}

export function ProgressBar2({ value, transcoded, label, valueText, size = 6, tone = 'accent', className }: ProgressBar2Props) {
  const main = clampPercent(value)
  return (
    <div
      className={[styles.bar, size === 4 && styles.thin, tone === 'error' && styles.error, className].filter(Boolean).join(' ')}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(main)}
      aria-valuetext={valueText}
    >
      {transcoded !== undefined && <i className={styles.transcode} style={{ inlineSize: `${clampPercent(transcoded)}%` }} />}
      <i className={styles.user} style={{ inlineSize: `${main}%` }} />
    </div>
  )
}
