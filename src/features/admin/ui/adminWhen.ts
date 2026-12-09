// One way to say "when" in the admin lists (audit F15): "5 minutes ago" or "3 hours ago" under a day, "Yesterday 3:00 PM", then "Dec 4", with the year only when it is not this year.

const DAY = 86_400_000

const dayStart = (ms: number) => {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

const capital = (text: string, lang: string) => text.charAt(0).toLocaleUpperCase(lang) + text.slice(1)

/** A past moment for a list cell, capitalised at the start; "–" for an unknown time (0 or NaN). */
export function adminWhen(ms: number, now: number, lang: string): string {
  if (!ms || !Number.isFinite(ms)) return '–'
  const ago = now - ms
  const rel = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  if (ago < 60_000) return capital(rel.format(0, 'second'), lang)
  if (ago < 3_600_000) return capital(rel.format(-Math.floor(ago / 60_000), 'minute'), lang)
  if (ago < DAY) return capital(rel.format(-Math.floor(ago / 3_600_000), 'hour'), lang)
  const time = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }).format(ms)
  // calendar days apart, rounded so a daylight-saving change does not matter
  if (Math.round((dayStart(now) - dayStart(ms)) / DAY) === 1) {
    return `${capital(rel.format(-1, 'day'), lang)} ${time}`
  }
  const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear()
  return new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) }).format(ms)
}
