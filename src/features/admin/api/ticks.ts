// The only place that converts Jellyfin ticks (100 ns units) to and from human units.

/** Ticks per millisecond, second, minute and hour. */
export const TICKS_PER_MS = 10_000
export const TICKS_PER_SECOND = 10_000_000
export const TICKS_PER_MINUTE = 60 * TICKS_PER_SECOND
export const TICKS_PER_HOUR = 60 * TICKS_PER_MINUTE

export const ticksToMs = (ticks: number | null | undefined): number => (ticks ?? 0) / TICKS_PER_MS
export const msToTicks = (ms: number): number => Math.round(ms * TICKS_PER_MS)
export const ticksToSeconds = (ticks: number | null | undefined): number => (ticks ?? 0) / TICKS_PER_SECOND
export const secondsToTicks = (s: number): number => Math.round(s * TICKS_PER_SECOND)
export const ticksToMinutes = (ticks: number | null | undefined): number => (ticks ?? 0) / TICKS_PER_MINUTE
export const minutesToTicks = (m: number): number => Math.round(m * TICKS_PER_MINUTE)
export const ticksToHours = (ticks: number | null | undefined): number => (ticks ?? 0) / TICKS_PER_HOUR
export const hoursToTicks = (h: number): number => Math.round(h * TICKS_PER_HOUR)

/** Task trigger `TimeOfDayTicks` to "HH:MM" and back (a daily or weekly trigger). */
export function timeOfDayTicksToHm(ticks: number | null | undefined): string {
  const total = Math.floor(ticksToMinutes(ticks))
  const h = Math.floor(total / 60) % 24
  const m = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function hmToTimeOfDayTicks(hm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hm.trim())
  if (!match) return null
  const h = Number(match[1])
  const m = Number(match[2])
  if (h > 23 || m > 59) return null
  return minutesToTicks(h * 60 + m)
}

/** Percent of a play position within a runtime, clamped to 0..100; 0 when the runtime is unknown. */
export function percentOf(positionTicks: number | null | undefined, runtimeTicks: number | null | undefined): number {
  if (!runtimeTicks || runtimeTicks <= 0 || !positionTicks) return 0
  return Math.min(100, Math.max(0, (positionTicks / runtimeTicks) * 100))
}
