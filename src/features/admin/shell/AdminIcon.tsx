// The shield icon of the drawer's Admin entry (24dp, follows the text colour).
import { dpCss } from '../../../theme/scale'

export function AdminIcon({ size = 24 }: { size?: number }) {
  const s = dpCss(size)
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} fill="currentColor" aria-hidden="true" focusable="false" style={{ flex: 'none' }}>
      <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z" />
    </svg>
  )
}
