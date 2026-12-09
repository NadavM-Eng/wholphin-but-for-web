// Where a person's setting comes from, as a small chip (board ST-Person): built-in, your default, set by you, their own choice, or a waiting change; focusable, with our own tooltip on hover, focus and tap.
import clsx from 'clsx'
import styles from './SourceChip.module.css'

export type ChipKind = 'builtin' | 'default' | 'admin' | 'mine' | 'pending'

const PATHS: Record<ChipKind, string> = {
  builtin: 'M12 2 3 7v10l9 5 9-5V7l-9-5zm0 2.3L18.6 8 12 11.7 5.4 8 12 4.3zM5 9.7l6 3.4v6.6l-6-3.4V9.7zm8 10v-6.6l6-3.4v6.6l-6 3.4z',
  default: 'M12 17.3 18.2 21l-1.6-7 5.4-4.8-7.2-.6L12 2 9.2 8.6 2 9.2l5.5 4.8L5.8 21z',
  admin: 'M12 2 4 5v6c0 5.1 3.4 9.7 8 11 4.6-1.3 8-5.9 8-11V5l-8-3zm0 2.2 6 2.2V11c0 4-2.6 7.7-6 8.9-3.4-1.2-6-4.9-6-8.9V6.4l6-2.2z',
  mine: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-2.7 0-8 1.3-8 4v2h16v-2c0-2.7-5.3-4-8-4z',
  pending: 'M12 2 4 5v6c0 5.1 3.4 9.7 8 11 4.6-1.3 8-5.9 8-11V5l-8-3zm0 2.2 6 2.2V11c0 4-2.6 7.7-6 8.9-3.4-1.2-6-4.9-6-8.9V6.4l6-2.2z',
}

export function ChipIcon({ kind }: { kind: ChipKind }) {
  return (
    <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[kind]} />
    </svg>
  )
}

/** `tip`: our tooltip (the admin panel's TipLayer); without it the chip is plain text (the legend). */
export function SourceChip({ kind, label, tip }: { kind: ChipKind; label: string; tip?: string }) {
  return (
    <span
      className={clsx(styles.chip, styles[kind])}
      data-source-chip={kind}
      tabIndex={tip ? 0 : undefined}
      data-tip={tip}
      data-tip-tap={tip ? '' : undefined}
      data-focusable={tip ? '' : undefined}
    >
      <ChipIcon kind={kind} />
      <span>{label}</span>
    </span>
  )
}
