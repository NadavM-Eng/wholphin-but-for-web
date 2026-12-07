// Hours as the access schedule keeps them (16.5 = 16:30) and as people type them ("16", "16:30", "4:30 pm", "1630").

/** 16.5 → "16:30"; 24 → "24:00". */
export function hoursText(h: number): string {
  const whole = Math.floor(h)
  const min = Math.round((h - whole) * 60)
  return `${String(whole).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

/** What was typed, as hours from 0 to 24; null when it is not a time. Minutes are kept as typed. */
export function parseHours(text: string): number | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, '')
  const m = /^(\d{1,2})(?::?(\d{2}))?(am|pm|a|p)?$/.exec(s)
  if (!m) return null
  let h = Number(m[1])
  const min = m[2] ? Number(m[2]) : 0
  const ap = m[3]
  if (min > 59) return null
  if (ap) {
    if (h < 1 || h > 12) return null
    if (ap.startsWith('p') && h !== 12) h += 12
    if (ap.startsWith('a') && h === 12) h = 0
  }
  const v = h + min / 60
  return v >= 0 && v <= 24 ? Math.round(v * 60) / 60 : null
}

/** The list's steps: every half hour from `from` to `to`. */
export function halfHours(from = 0, to = 24): number[] {
  const out: number[] = []
  for (let h = from; h <= to; h += 0.5) out.push(h)
  return out
}
