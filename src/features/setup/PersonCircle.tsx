// One circle on "Who's watching?": the person's Jellyfin picture or first letter, the name with a small lock when a press asks for a password, or the "Another account" plus circle.
import clsx from 'clsx'
import { useRef, useState, type CSSProperties } from 'react'
import { CardFrame, type CardActions } from '../../ui'
import { personColorCss } from './personColor'
import styles from './PersonCircle.module.css'
import { SignInIcon } from './SignInIcon'

// Sizes follow the grid's --circle and --name-size (PeopleGrid.module.css), as on the boards: plus 0.32 x circle, lock 0.8 x name.
const PLUS_SIZE: CSSProperties = { width: 'calc(var(--circle) * 0.32)', height: 'calc(var(--circle) * 0.32)' }
const LOCK_SIZE: CSSProperties = { width: 'calc(var(--name-size) * 0.8)', height: 'calc(var(--name-size) * 0.8)' }

export type PersonCircleProps = CardActions & {
  /** `add`: the "Another account" circle (plus sign, no picture). */
  variant?: 'person' | 'add'
  /** Jellyfin user id: drives the circle colour (personColor: upstream's hue, bounded lightness). */
  id?: string
  name: string
  imageSrc?: string | null
  /** A press asks for a password or a PIN first: the lock after the name. */
  locked?: boolean
  /** Spoken after the name when `locked` (the lock itself is a picture). */
  lockedLabel?: string
  /** The password panel is open for this circle. */
  selected?: boolean
  /** The password panel is open for someone else. */
  dimmed?: boolean
  surfaceProps?: Record<string, string | number | boolean | undefined>
}

export function PersonCircle({
  variant = 'person',
  id,
  name,
  imageSrc,
  locked,
  lockedLabel,
  selected,
  dimmed,
  surfaceProps,
  ...actions
}: PersonCircleProps) {
  const [failed, setFailed] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const add = variant === 'add'
  const letter = [...(name || id || '?')][0]?.toLocaleUpperCase() ?? '?'
  return (
    <div
      ref={root}
      className={clsx(styles.root, add && styles.add, selected && styles.selected, dimmed && styles.dimmed)}
      data-person-circle={add ? 'add' : 'person'}
      data-selected={selected || undefined}
    >
      <CardFrame
        label={name}
        shape="circle"
        ring="onSurface"
        focusScale={1}
        // web: a colour band where the letter reads and the circle shows on every theme (upstream's id colour is unbounded)
        container={add ? 'var(--c-surface-3)' : personColorCss(id)}
        surfaceProps={{
          'aria-description': locked ? lockedLabel : undefined,
          // only circles that open the password panel say whether it is open
          'aria-expanded': locked || add ? !!selected : undefined,
          ...surfaceProps,
        }}
        {...actions}
        className={styles.circle}
      >
        <span className={styles.center}>
          {add ? (
            <SignInIcon name="plus" strokeWidth={1.8} style={PLUS_SIZE} />
          ) : imageSrc && failed !== imageSrc ? (
            <img src={imageSrc} alt="" className={styles.img} draggable={false} onError={() => setFailed(imageSrc)} />
          ) : (
            <span className={styles.letter}>{letter}</span>
          )}
        </span>
      </CardFrame>
      {/* The name is part of the tap target for mouse and touch; the circle keeps focus and the label. */}
      <span
        className={styles.name}
        aria-hidden
        onClick={() => {
          const surface = root.current?.querySelector<HTMLElement>('[data-card-surface]')
          surface?.focus({ preventScroll: true })
          surface?.click()
        }}
        onContextMenu={actions.onContextMenu}
      >
        <bdi className={styles.nameText}>{name}</bdi>
        {locked && <SignInIcon name="lock" className={styles.lock} style={LOCK_SIZE} />}
      </span>
    </div>
  )
}
