// A round avatar showing the first letter of a name, coloured from the id by the app's idColor helper.
import { idColorCss } from '../../../ui/lib/idColor'
import styles from './Avatar.module.css'

export type AvatarProps = {
  name: string
  /** Id the colour comes from; without it the avatar uses the neutral colour. */
  id?: string | null
  /** Diameter in dp; default 36. */
  size?: number
  className?: string
}

export function initialOf(name: string): string {
  const first = Array.from(name.trim())[0]
  return first ? first.toLocaleUpperCase() : '?'
}

export function Avatar({ name, id, size = 36, className }: AvatarProps) {
  return (
    <span
      className={[styles.avatar, className].filter(Boolean).join(' ')}
      style={{
        inlineSize: `${size}px`,
        blockSize: `${size}px`,
        ...(id ? { background: idColorCss(id) } : null),
      }}
      aria-hidden="true"
    >
      {initialOf(name)}
    </span>
  )
}
