// The small stroke icons of the playing-session buttons (pause, play, stop, message), 18dp as drawn in mockup A2.
import { dpCss } from '../../../theme/scale'

export type ActionIconName = 'pause' | 'play' | 'stop' | 'message'

export function ActionIcon({ name }: { name: ActionIconName }) {
  const s = dpCss(18)
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === 'pause' && <path d="M9 5v14M15 5v14" />}
      {name === 'play' && <path d="M7 5l12 7-12 7z" />}
      {name === 'stop' && <rect x="6" y="6" width="12" height="12" rx="1" />}
      {name === 'message' && <path d="M4 5h16v11H9l-5 4z" />}
    </svg>
  )
}
