// The sign-up and reset pages' rules without any screen: which view a request's status leads to, the form's checks, and "2 hours ago".
import type { TFunction } from 'i18next'
import { isValidUsername, NOTE_MAX, USERNAME_MAX, USERNAME_MIN, type SignupStatus } from '../../api/signup'

/** What the person's page shows for a stored request. */
export type RequestView = 'waiting' | 'choose-password' | 'link-expired' | 'rejected' | 'no-answer' | 'finished' | 'gone'

/** The view for a status; `gone` when the server no longer knows the ticket (a new link replaced it, or it was erased). */
export function viewOf(status: SignupStatus | 'gone'): RequestView {
  if (status === 'gone') return 'gone'
  switch (status.state) {
    case 'pending':
      return 'waiting'
    case 'approved':
      return status.linkExpired ? 'link-expired' : 'choose-password'
    case 'rejected':
      return 'rejected'
    case 'expired':
      return 'no-answer'
    case 'done':
      return 'finished'
    case 'withdrawn':
      return 'gone'
  }
}

export type FormErrors = Partial<Record<'username' | 'note', 'length' | 'chars' | 'missing' | 'long'>>

/** The form's own checks, before anything is sent (the server applies the same rules). */
export function checkSignupForm(v: { username: string; note: string }): FormErrors {
  const errors: FormErrors = {}
  const name = v.username.normalize('NFC').trim()
  const len = [...name].length
  if (len < USERNAME_MIN || len > USERNAME_MAX) errors.username = 'length'
  else if (!isValidUsername(name)) errors.username = 'chars'
  const note = v.note.trim()
  if (!note) errors.note = 'missing'
  else if ([...note].length > NOTE_MAX) errors.note = 'long'
  return errors
}

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
]

/** "2 hours ago" in the page's language; "now" under a minute. */
export function sentAgo(sentAt: number, now: number, locale: string): string {
  const diff = Math.max(0, now - sentAt)
  const fmt = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  for (const [unit, ms] of UNITS) if (diff >= ms) return fmt.format(-Math.floor(diff / ms), unit)
  return fmt.format(0, 'minute')
}

/** True when the owner gave the account another name than the one asked for (compared as Jellyfin does). */
export function wasRenamed(askedName: string, finalName: string | null): boolean {
  if (!askedName || !finalName) return false
  return askedName.normalize('NFC').trim().toUpperCase() !== finalName.normalize('NFC').trim().toUpperCase()
}

/**
 * True while the sign-in page shows the request card: a stored request whose answer is still loading, or any view but
 * finished or gone. The card then takes the place of "Create an account", so nobody sends a second request (designer,
 * flow test G07). A failed status read shows no card, so the button stays.
 */
export function requestCardShows(hasStored: boolean, status: SignupStatus | 'gone' | undefined, failed: boolean): boolean {
  if (!hasStored) return false
  if (status === undefined) return !failed
  const view = viewOf(status)
  return view !== 'finished' && view !== 'gone'
}

/**
 * The language buttons' order (designer, flow test G08): English first, then the others as the owner listed them. The
 * row stays left to right in every page, so English sits on the left, a right-to-left reader meets their own language
 * first, and nothing moves when the page switches.
 */
export function languageOrder(languages: readonly string[]): string[] {
  return [...languages.filter((l) => l === 'en'), ...languages.filter((l) => l !== 'en')]
}

/**
 * "in 40 minutes", "in 2 hours", "tomorrow": how long the server asks to wait before the next request, rounded up, in
 * the page's language (owner: the real wait, not always "tomorrow").
 */
export function waitText(seconds: number, locale: string): string {
  const fmt = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const minutes = Math.max(1, Math.ceil(seconds / 60))
  if (minutes < 60) return fmt.format(minutes, 'minute')
  const hours = Math.ceil(minutes / 60)
  if (hours < 24) return fmt.format(hours, 'hour')
  return fmt.format(Math.ceil(hours / 24), 'day')
}

/** The banner for a refused request: the real wait when the server said it. */
export function limitMessage(t: TFunction, retryAfterS: number | null, locale: string): string {
  return retryAfterS ? t('web_signup_err_limit_wait', { when: waitText(retryAfterS, locale) }) : t('web_signup_err_limit')
}
