// The QR icon of the drawer's Quick Connect entry (24dp, filled, follows the text colour; Material Icons "qr_code", Apache-2.0).
import { dpCss } from '../../theme/scale'

export function QuickConnectIcon({ size = 24 }: { size?: number }) {
  const s = dpCss(size)
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} fill="currentColor" aria-hidden="true" focusable="false" style={{ flex: 'none' }}>
      <path d="M3 11h8V3H3v8zm2-6h4v4H5V5zM3 21h8v-8H3v8zm2-6h4v4H5v-4zM13 3v8h8V3h-8zm6 6h-4V5h4v4zm0 10h2v2h-2zm-6-6h2v2h-2zm2 2h2v2h-2zm-2 2h2v2h-2zm2 2h2v2h-2zm2-2h2v2h-2zm0-4h2v2h-2zm2 2h2v2h-2z" />
    </svg>
  )
}
