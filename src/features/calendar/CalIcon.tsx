// The Calendar's line icons (drawn for the C3 boards, also used by Request content): chevrons, filter, play, bell, check, close, info, arrow, episode, warning, plug, link, home, refresh, gear, calendar, request (plus in a square), search, dash, key and clock (asking for access).
import type { CSSProperties } from 'react'
import { dpCss } from '../../theme/scale'

const STROKES = {
  chevronDown: <path d="M6 9l6 6 6-6" />,
  chevronUp: <path d="M6 15l6-6 6 6" />,
  chevronStart: <path d="M15 5l-7 7 7 7" />,
  chevronEnd: <path d="M9 5l7 7-7 7" />,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
  bell: (
    <>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l9-9M16 7l3 3M14 9l2 2" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.5v.5" />
    </>
  ),
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  episode: (
    <>
      <rect x="3" y="7" width="18" height="12" rx="1.5" />
      <path d="M8.5 3.5L12 7l3.5-3.5" />
    </>
  ),
  warning: (
    <>
      <path d="M12 3.5l9.5 16.5h-19z" />
      <path d="M12 10v4.5M12 17v.5" />
    </>
  ),
  plug: (
    <>
      <path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0z" />
      <path d="M12 17v4" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  home: <path d="M4 11l8-6.5 8 6.5v9h-5.5v-5.5h-5V20H4z" />,
  refresh: (
    <>
      <path d="M20 12a8 8 0 1 1-2.3-5.7" />
      <path d="M20 4v5h-5" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
      <path d="M8 14h2M14 14h2M8 17h2" />
    </>
  ),
  /** Request (the plus in a square): the bell stays for "Waiting for approval" / requested. */
  request: (
    <>
      <rect x="3.5" y="4" width="17" height="16" rx="1" />
      <path d="M12 8.5v7M8.5 12h7" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  /** The dash of a partly ticked checkbox ("All seasons"). */
  dash: <path d="M6 12h12" />,
} as const

export type CalIconName = keyof typeof STROKES | 'play'

export type CalIconProps = {
  name: CalIconName
  /** Size in dp. */
  size?: number
  strokeWidth?: number
  className?: string
  style?: CSSProperties
}

export function CalIcon({ name, size = 20, strokeWidth = 2, className, style }: CalIconProps) {
  const box: CSSProperties = { width: dpCss(size), height: dpCss(size), flex: 'none', ...style }
  if (name === 'play')
    return (
      <svg viewBox="0 0 24 24" aria-hidden className={className} style={box}>
        <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
      </svg>
    )
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={className}
      style={box}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {STROKES[name]}
    </svg>
  )
}
