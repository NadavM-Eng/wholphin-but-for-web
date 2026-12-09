// The Maintenance pages' arithmetic: a scheduled task as a table row (category, from a plugin, last run, how long it took, its result), how long things took, what a trigger says, when a task runs next, and the trigger the add/edit dialog builds.
import type { TaskInfo, TaskTriggerInfo } from '@jellyfin/sdk/lib/generated-client/models'

export const TICKS_PER_MS = 10_000
export const TICKS_PER_HOUR = 3600 * 1000 * TICKS_PER_MS

/** Task categories of the server itself; any other category is a plugin's. */
const CORE_CATEGORIES = new Set(['Application', 'Library', 'Maintenance', 'Live TV'])

/** Our own words for the server's four task categories (the server sends them in English whatever its language). */
const CATEGORY_KEYS: Record<string, string> = {
  Application: 'web_admin_maint_cat_application',
  Library: 'web_admin_maint_cat_library',
  Maintenance: 'web_admin_maint_cat_maintenance',
  'Live TV': 'web_admin_maint_cat_livetv',
}

/** A task category to show: ours for the core four, a plugin's own name as it comes. */
export function categoryLabel(category: string | null | undefined, t: (key: string) => string): string {
  if (!category) return ''
  const key = CATEGORY_KEYS[category]
  return key ? t(key) : category
}

export type TaskResult = 'running' | 'completed' | 'failed' | 'cancelled' | 'never'

export interface TaskRow {
  id: string
  name: string
  category: string
  fromPlugin: boolean
  /** UTC ms the last run started; null when it never ran. */
  lastRan: number | null
  /** How long the last run took, in ms. */
  took: number | null
  result: TaskResult
  /** 0..100 while running (null when the server reports none yet). */
  percent: number | null
  cancelling: boolean
  error: string | null
}

export function isFromPlugin(category: string | null | undefined): boolean {
  return !!category && !CORE_CATEGORIES.has(category)
}

export function taskRow(task: TaskInfo): TaskRow {
  const last = task.LastExecutionResult
  const start = last?.StartTimeUtc ? Date.parse(last.StartTimeUtc) : Number.NaN
  const end = last?.EndTimeUtc ? Date.parse(last.EndTimeUtc) : Number.NaN
  const running = task.State === 'Running' || task.State === 'Cancelling'
  const status = last?.Status
  return {
    id: task.Id ?? '',
    name: task.Name ?? task.Key ?? '',
    category: task.Category ?? '',
    fromPlugin: isFromPlugin(task.Category),
    lastRan: Number.isFinite(start) ? start : null,
    took: Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, end - start) : null,
    result: running ? 'running' : !last ? 'never' : status === 'Failed' || status === 'Aborted' ? 'failed' : status === 'Cancelled' ? 'cancelled' : 'completed',
    percent: running ? (task.CurrentProgressPercentage ?? null) : null,
    cancelling: task.State === 'Cancelling',
    error: last?.ErrorMessage ?? null,
  }
}

/** Intl.DurationFormat (2025 browsers; not in this TypeScript's lib yet). */
const DurationFormat = (Intl as unknown as { DurationFormat?: new (lang: string, o: { style: 'short' }) => { format: (d: Record<string, number>) => string } }).DurationFormat

/**
 * How long a task took: in English "12 s", "26 min", "1 min 4 s", "2 h 5 min", under a second "< 1 s" (as the boards
 * show); in other languages the browser's own short duration words (Hebrew "12 שנ׳"), so no Latin unit lands in a
 * right-to-left line.
 */
export function tookText(ms: number, lang = 'en'): string {
  const s = Math.round(ms / 1000)
  const m = Math.floor(s / 60)
  const h = Math.floor(m / 60)
  const parts: Record<string, number> = s < 60 ? { seconds: Math.max(s, 1) } : m < 10 && s % 60 ? { minutes: m, seconds: s % 60 } : m < 60 ? { minutes: m } : m % 60 ? { hours: h, minutes: m % 60 } : { hours: h }
  if (!lang.toLowerCase().startsWith('en') && DurationFormat) {
    const text = new DurationFormat(lang, { style: 'short' }).format(parts)
    return s < 1 ? `< ${text}` : text
  }
  if (s < 1) return '< 1 s'
  if (s < 60) return `${s} s`
  if (m < 10 && s % 60) return `${m} min ${s % 60} s`
  if (m < 60) return `${m} min`
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`
}

export type TriggerKind = 'DailyTrigger' | 'WeeklyTrigger' | 'IntervalTrigger' | 'StartupTrigger'
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
export type WeekDay = (typeof DAYS)[number]

/** The intervals the dialog offers, in hours (15 min to 24 h, as jellyfin-web). */
export const INTERVAL_HOURS = [0.25, 0.5, 0.75, 1, 2, 3, 4, 6, 8, 12, 24] as const

/** What a trigger is made of, in the dialog's terms. */
export interface TriggerDraft {
  kind: TriggerKind
  /** Hours from midnight (daily, weekly). */
  at: number
  day: WeekDay
  /** Hours between runs (interval). */
  every: number
  /** Hours after which the task is stopped; null: no limit. */
  stopAfter: number | null
}

export function toDraft(tr: TaskTriggerInfo): TriggerDraft {
  return {
    kind: (tr.Type as TriggerKind) ?? 'DailyTrigger',
    at: (tr.TimeOfDayTicks ?? 0) / TICKS_PER_HOUR,
    day: ((tr.DayOfWeek as WeekDay | undefined) ?? 'Sunday') as WeekDay,
    every: tr.IntervalTicks ? tr.IntervalTicks / TICKS_PER_HOUR : 24,
    stopAfter: tr.MaxRuntimeTicks ? tr.MaxRuntimeTicks / TICKS_PER_HOUR : null,
  }
}

export function fromDraft(d: TriggerDraft): TaskTriggerInfo {
  const out: TaskTriggerInfo = { Type: d.kind }
  if (d.kind === 'DailyTrigger' || d.kind === 'WeeklyTrigger') out.TimeOfDayTicks = Math.round(d.at * TICKS_PER_HOUR)
  if (d.kind === 'WeeklyTrigger') out.DayOfWeek = d.day
  if (d.kind === 'IntervalTrigger') out.IntervalTicks = Math.round(d.every * TICKS_PER_HOUR)
  if (d.stopAfter != null && d.stopAfter > 0) out.MaxRuntimeTicks = Math.round(d.stopAfter * TICKS_PER_HOUR)
  return out
}

/** When the task next starts by itself (local ms), or null when only the server start or a person starts it. */
export function nextRun(triggers: readonly TaskTriggerInfo[] | null | undefined, now: number, lastEnd: number | null): number | null {
  let best: number | null = null
  const take = (t: number) => (best = best == null || t < best ? t : best)
  for (const tr of triggers ?? []) {
    const d = toDraft(tr)
    if (d.kind === 'DailyTrigger' || d.kind === 'WeeklyTrigger') {
      const base = new Date(now)
      for (let i = 0; i <= 7; i++) {
        const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i)
        const at = day.getTime() + Math.round(d.at * 3_600_000)
        if (at <= now) continue
        if (d.kind === 'WeeklyTrigger' && DAYS[day.getDay()] !== d.day) continue
        take(at)
        break
      }
    } else if (d.kind === 'IntervalTrigger') {
      const step = d.every * 3_600_000
      take(lastEnd != null ? Math.max(now, lastEnd + step) : now + step)
    }
  }
  return best
}

/** "Today 2:00 PM", "Yesterday 3:00 AM", or the date ("Nov 28"). */
/**
 * A moment in full on the task page: "Today, Dec 8 · 4:35 AM" (also Yesterday and Tomorrow), else "Dec 4 · 4:35 AM",
 * with the year when it is not this year. The date is said once (audit F03: "Dec 4, Dec 4 · 4:35 AM").
 */
export function fullWhenText(ms: number, now: number, lang: string): string {
  const d = new Date(ms)
  const n = new Date(now)
  const days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000)
  const date = new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', ...(d.getFullYear() !== n.getFullYear() ? { year: 'numeric' } : {}) }).format(d)
  const time = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }).format(d)
  if (Math.abs(days) <= 1) {
    const word = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(-days, 'day')
    return `${word.charAt(0).toLocaleUpperCase(lang) + word.slice(1)}, ${date} · ${time}`
  }
  return `${date} · ${time}`
}

export function whenText(ms: number, now: number, lang: string, withTime = true): string {
  const d = new Date(ms)
  const n = new Date(now)
  const days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000)
  const time = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }).format(d)
  if (days === 0 || days === 1) {
    const word = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(-days, 'day')
    const cap = word.charAt(0).toLocaleUpperCase(lang) + word.slice(1)
    return withTime ? `${cap} ${time}` : cap
  }
  return new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', ...(d.getFullYear() !== n.getFullYear() ? { year: 'numeric' } : {}) }).format(d)
}
