// The activity log's pure logic: what kind each server event is, one list of events from the log and Playback Reporting, the filters (person, device, kind) applied to what was loaded, plays per day, and how far a play got.
import type { ActivityLogEntry } from '@jellyfin/sdk/lib/generated-client/models'
import { normaliseId } from '../overview/statsModel'
import { includesPerson, type PeopleChoice } from '../ui/peopleChoice'

export type ActivityKind = 'play' | 'signin' | 'failed' | 'change' | 'system'
export const ACTIVITY_KINDS: readonly ActivityKind[] = ['play', 'signin', 'failed', 'change', 'system']

export interface ActivityEvent {
  /** Unique within one load. */
  key: string
  /** UTC ms. */
  at: number
  kind: ActivityKind
  userId: string | null
  itemId: string | null
  /** A play: the item's name as the plugin stored it (null from the log). Other events: the server's own sentence. */
  text: string | null
  /** The server's short note (an address, a version), as written. */
  note: string | null
  severity: string | null
  /** The log's own type ("AuthenticationFailed"); null for plays from Playback Reporting. */
  type?: string | null
  /** Plays from Playback Reporting only. */
  client: string | null
  device: string | null
  method: 'direct' | 'transcode' | null
  seconds: number | null
}

/** Log types that are left out: a session coming online or going away (most of a log, said in the page's note), and a play's stop (the play is one row). */
const HIDDEN = new Set(['SessionStarted', 'SessionEnded', 'VideoPlaybackStopped', 'AudioPlaybackStopped'])
const PLAYS = new Set(['VideoPlayback', 'AudioPlayback'])

/** The kind of a log entry, or null when it is not listed. */
export function kindOf(type: string | null | undefined): ActivityKind | null {
  if (!type || HIDDEN.has(type)) return null
  if (PLAYS.has(type)) return 'play'
  if (type === 'AuthenticationSucceeded') return 'signin'
  if (type === 'AuthenticationFailed' || type === 'UserLockedOut') return 'failed'
  if (type.startsWith('User')) return 'change'
  return 'system'
}

/** Log entries → events; plays are left out when Playback Reporting gives them instead (`pluginPlays`). */
export function logToEvents(entries: readonly ActivityLogEntry[], pluginPlays: boolean): ActivityEvent[] {
  const out: ActivityEvent[] = []
  for (const e of entries) {
    const kind = kindOf(e.Type)
    if (!kind || (kind === 'play' && pluginPlays)) continue
    const at = e.Date ? Date.parse(e.Date) : Number.NaN
    if (!Number.isFinite(at)) continue
    out.push({
      key: `log-${e.Id ?? out.length}`,
      at,
      kind,
      userId: normaliseId(e.UserId),
      itemId: normaliseId(e.ItemId),
      text: kind === 'play' ? null : (e.Name ?? null),
      note: e.ShortOverview ?? null,
      severity: e.Severity ?? null,
      type: e.Type ?? null,
      client: null,
      device: null,
      method: null,
      seconds: null,
    })
  }
  return out
}

/** A device as the plugin names it: its name and app (the device list's `Name` and `AppName`). */
export const deviceKey = (name: string | null | undefined, app: string | null | undefined): string => `${name ?? ''}␟${app ?? ''}`

export interface ActivityFilters {
  /** Everyone (events without a person too), some people, or everyone except some. */
  people: PeopleChoice
  /** `deviceKey` of a device. */
  device: string | null
  kind: ActivityKind | null
}

/** The events that pass the filters, newest first. A device is known for plays only, so a device filter keeps plays alone. */
export function filterEvents(events: readonly ActivityEvent[], f: ActivityFilters): ActivityEvent[] {
  return events
    .filter((e) => includesPerson(f.people, e.userId) && (!f.kind || e.kind === f.kind) && (!f.device || (e.kind === 'play' && deviceKey(e.device, e.client) === f.device)))
    .sort((a, b) => b.at - a.at)
}

/** How many events of each kind (for the type filter's counts). */
export function countKinds(events: readonly ActivityEvent[]): Record<ActivityKind, number> {
  const out: Record<ActivityKind, number> = { play: 0, signin: 0, failed: 0, change: 0, system: 0 }
  for (const e of events) out[e.kind]++
  return out
}

/** Local calendar day of `ms` as a number (yyyymmdd), for grouping. */
export function dayKey(ms: number): number {
  const d = new Date(ms)
  return d.getFullYear() * 10_000 + (d.getMonth() + 1) * 100 + d.getDate()
}

/** The share of an item at which a play counts as finished (the server marks an item played at 90%). */
export const FINISHED_SHARE = 0.9

export type HowFar = { state: 'playing'; share: number } | { state: 'finished' } | { state: 'part'; share: number; watchedMin: number; totalMin: number } | null

/**
 * How far a play got, from the seconds Playback Reporting counted and the item's length: finished from 90% on,
 * otherwise the minutes watched of the length (a resumed play counts only its own minutes). Null when either is unknown.
 */
export function howFar(seconds: number | null, runtimeTicks: number | null | undefined, playing?: { positionTicks: number | null | undefined }): HowFar {
  const total = runtimeTicks ? runtimeTicks / 10_000_000 : 0
  if (playing) return { state: 'playing', share: total && playing.positionTicks ? Math.min(1, playing.positionTicks / 10_000_000 / total) : 0 }
  if (seconds == null || !total) return null
  const share = Math.min(1, seconds / total)
  if (share >= FINISHED_SHARE) return { state: 'finished' }
  return { state: 'part', share, watchedMin: Math.round(seconds / 60), totalMin: Math.max(1, Math.round(total / 60)) }
}

/** Plays per local day over the last `days` days ending today (oldest first). */
export function playsPerDay(events: readonly ActivityEvent[], days: number, nowMs: number): { start: number; count: number }[] {
  const today = new Date(nowMs)
  const out: { start: number; count: number }[] = []
  for (let i = days - 1; i >= 0; i--) out.push({ start: new Date(today.getFullYear(), today.getMonth(), today.getDate() - i).getTime(), count: 0 })
  const index = new Map(out.map((d, i) => [dayKey(d.start), i]))
  for (const e of events) {
    if (e.kind !== 'play') continue
    const i = index.get(dayKey(e.at))
    if (i != null) out[i]!.count++
  }
  return out
}

/** The network address a log note names ("IP address: 192.0.2.44"), if any. */
export function addressIn(note: string | null | undefined): string | null {
  const m = /\b((?:\d{1,3}\.){3}\d{1,3}|[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7})\b/i.exec(note ?? '')
  return m ? m[1]! : null
}
