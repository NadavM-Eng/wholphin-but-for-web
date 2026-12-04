// The small stroke icon of a library's content type in the Libraries list (film, screen, note, book, video).
import { dpCss } from '../../../theme/scale'

export function TypeIcon({ type }: { type: string | null | undefined }) {
  const path =
    type === 'movies' ? (
      <>
        <rect x="3" y="5" width="18" height="14" rx="1" />
        <path d="M7 5v14M17 5v14M3 9h4M3 15h4M17 9h4M17 15h4" />
      </>
    ) : type === 'tvshows' ? (
      <>
        <rect x="3" y="5" width="18" height="12" rx="1" />
        <path d="M9 21h6M12 17v4" />
      </>
    ) : type === 'music' || type === 'musicvideos' ? (
      <>
        <path d="M9 18V5l11-2v13" />
        <circle cx="6.5" cy="18" r="2.5" />
        <circle cx="17.5" cy="16" r="2.5" />
      </>
    ) : type === 'books' ? (
      <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5" />
    ) : (
      <>
        <rect x="4" y="4" width="14" height="16" rx="1" />
        <path d="M20 7v13a1 1 0 0 1-1 1H7M9.5 9l4 3-4 3z" />
      </>
    )
  return (
    <svg width={dpCss(20)} height={dpCss(20)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
      {path}
    </svg>
  )
}
