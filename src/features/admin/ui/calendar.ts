// Calendar arithmetic for our own date pickers (local days as midnight timestamps): a month as weeks starting on Monday, day keys for the address, and the number of days in a range.
import { addDays, localDay } from '../overview/statsModel'

/** "2026-12-02" for a local day. */
export function dayKey(day: number): string {
  const d = new Date(day)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The local day of "2026-12-02"; null when it is not a real date. */
export function parseDayKey(key: string | null | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? '')
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d.getTime() : null
}

/** First day of the month that holds `day`. */
export function monthOf(day: number): number {
  const d = new Date(day)
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime()
}

/** The month `n` months after the month of `day`. */
export function addMonths(day: number, n: number): number {
  const d = new Date(day)
  return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime()
}

/** The month's days in weeks from Monday; null pads the first and last week. */
export function monthWeeks(month: number): (number | null)[][] {
  const first = monthOf(month)
  const lead = (new Date(first).getDay() + 6) % 7
  const cells: (number | null)[] = Array(lead).fill(null)
  for (let day = first; new Date(day).getMonth() === new Date(first).getMonth(); day = addDays(day, 1)) cells.push(day)
  while (cells.length % 7) cells.push(null)
  const weeks: (number | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

/** Days from `a` to `b`, both counted. */
export function daysBetween(a: number, b: number): number {
  return Math.round((localDay(Math.max(a, b)) - localDay(Math.min(a, b))) / 86_400_000) + 1
}
