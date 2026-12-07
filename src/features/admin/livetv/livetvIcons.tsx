// The Live TV page's line icons as drawn on its boards (tuner, channel, guide, clock), 24-unit paths for TileIcon and EmptyBlock.

export const LIVETV_ICONS = {
  tv: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="1" />
      <path d="M8 21h8M12 18v3" />
    </>
  ),
  live: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8.5l5 3.5-5 3.5z" />
    </>
  ),
  cal: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="1" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </>
  ),
  time: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
} as const
