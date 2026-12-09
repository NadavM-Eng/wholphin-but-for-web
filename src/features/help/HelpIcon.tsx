// The Help pages' thin line icons (the guides' tile icons, close, done, the "Show me where" pointer, page arrows), drawn as on the designer's GD boards.
import type { CSSProperties } from 'react'
import { dpCss } from '../../theme/scale'

const STROKES = {
  userPlus: (
    <>
      <circle cx="10" cy="8" r="4" />
      <path d="M2.5 20.5c.9-3.8 3.8-5.8 7.5-5.8 1.6 0 3 .4 4.2 1.1" />
      <path d="M18.5 14v6M15.5 17h6" />
    </>
  ),
  key: (
    <>
      <circle cx="7.5" cy="15.5" r="4" />
      <path d="M10.5 12.5L20 3M16.5 6.5l2.5 2.5M14 9l2 2" />
    </>
  ),
  tv: (
    <>
      <rect x="3" y="5" width="18" height="12" rx="1.5" />
      <path d="M8 21h8M12 17v4" />
    </>
  ),
  phone: (
    <>
      <rect x="6.5" y="2.5" width="11" height="19" rx="2" />
      <path d="M11 18.5h2" />
    </>
  ),
  plusBox: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
      <path d="M12 8v8M8 12h8" />
    </>
  ),
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  lang: (
    <>
      <path d="M3.5 5.5h9M8 3.5v2M10.8 5.5c-.8 3.6-3.4 6.6-6.8 8" />
      <path d="M6 9.5c1.2 1.6 2.7 2.8 4.5 3.6" />
      <path d="M12.5 20.5l4-9.5 4 9.5M14 17h5" />
    </>
  ),
  pointer: (
    <>
      <path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11" />
      <path d="M12 10.5V9a1.5 1.5 0 0 1 3 0v2" />
      <path d="M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.5a6 6 0 0 1-4.9-2.6L4 14.6a1.5 1.5 0 0 1 2.4-1.8L9 15.5" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.7.3-1 .8-1 1.5v.7" />
      <path d="M12 17v.4" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  // "back" and "forward" in a left-to-right page; a right-to-left page mirrors them (see HelpIcon)
  back: <path d="M15 5l-7 7 7 7" />,
  forward: <path d="M9 5l7 7-7 7" />,
}

export type HelpIconName = keyof typeof STROKES

export type HelpIconProps = {
  name: HelpIconName
  /** Size in dp. */
  size?: number
  strokeWidth?: number
  className?: string
  style?: CSSProperties
}

export function HelpIcon({ name, size = 24, strokeWidth = 2, className, style }: HelpIconProps) {
  const directional = name === 'back' || name === 'forward'
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={className}
      // arrows point along the reading direction
      style={{ width: dpCss(size), height: dpCss(size), flex: 'none', ...(directional ? { transform: 'scaleX(var(--help-dir, 1))' } : null), ...style }}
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
