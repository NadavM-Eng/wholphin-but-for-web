// Small 18dp stroke icons for quiet text buttons and fields (design D): plus, search, refresh.
import { dpCss } from '../../../theme/scale'

const PATHS = {
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="M20 20l-4.5-4.5" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 12a8 8 0 1 1-2.3-5.7" />
      <path d="M20 4v5h-5" />
    </>
  ),
} as const

export type LineIconName = keyof typeof PATHS

export function LineIcon({ name, size = 18, className }: { name: LineIconName; size?: number; className?: string }) {
  return (
    <svg className={className} width={dpCss(size)} height={dpCss(size)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
      {PATHS[name]}
    </svg>
  )
}
