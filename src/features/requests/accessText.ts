// Small helpers of asking for access: the day a declined person may ask again, and whether they may ask now.
import type { MyAccess } from '../../api/seerrAccess'

/** The day a declined person may ask again ("Tuesday, Dec 15"). */
export function askAgainDay(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, { weekday: 'long', month: 'short', day: 'numeric' }).format(Date.parse(iso))
}

/** Can ask now: never asked, or declined and the wait is over. */
export function canAskNow(m: MyAccess, now: number): boolean {
  if (m.state === 'none') return true
  if (m.state !== 'declined') return false
  return !m.canAskAgainAt || Date.parse(m.canAskAgainAt) <= now
}
