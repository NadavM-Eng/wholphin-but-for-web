// Pure mappings behind the Overview: where an attention item leads, its tone, running tasks, activity rows and counts, short ages, clock text and the transcode reasons.
import { sessionOrder } from '../api/nowPlaying'
import type { ActivityLogEntry, SessionInfoDto, TaskInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { nav } from '../../../app/nav'
import type { AttentionItem, AttentionKind } from '../api/useAttention'
import type { NowPlayingRow } from '../api/nowPlaying'
import { FAILED_SIGNIN_WINDOW_MS } from '../api/queries'
import { ticksToMs } from '../api/ticks'
import { SUBJECTS, isShipped, type Subject, type SubjectId } from '../shell/subjects'
import { ACTIVITY_PERIODS, activitySearch } from '../devices/useActivityParams'
import type { PeopleChoice } from '../ui/peopleChoice'

/** The route an attention item opens, or null when its subject is not shipped yet (then the row is plain text). */
export function attentionHref(item: AttentionItem, subjects: readonly Subject[] = SUBJECTS): string | null {
  const { area, id } = item.target
  switch (area) {
    case 'server':
      return isShipped('server', subjects) ? nav.admin.server() : null
    case 'tasks':
      if (!isShipped('maintenance', subjects)) return null
      return id ? nav.admin.task(id) : nav.admin.tasks()
    case 'plugins':
      if (!isShipped('plugins', subjects)) return null
      return id ? nav.admin.plugin(id) : nav.admin.plugins()
  }
}

/** Link of a block heading ("All activity"...): the subject's route when it is shipped, else null. */
export function subjectLink(id: SubjectId, path: string, subjects: readonly Subject[] = SUBJECTS): string | null {
  return isShipped(id, subjects) ? path : null
}

/**
 * The Activity log a watching chart links to: its kind of event (plays or sign-ins) for the chart's people, over the
 * shortest log period that covers the chart's period (the log offers 1, 7, 30 and 90 days). Null while Activity is
 * not shipped.
 */
export function activityLink(kind: 'play' | 'signin', days: number, people: PeopleChoice, subjects: readonly Subject[] = SUBJECTS): string | null {
  const period = ACTIVITY_PERIODS.find((p) => p >= days) ?? ACTIVITY_PERIODS[ACTIVITY_PERIODS.length - 1]
  return subjectLink('devices', `${nav.admin.activity()}${activitySearch({ kind, days: period, people })}`, subjects)
}

export type AttentionTone = 'err' | 'warn' | 'note'

/** How loud an attention row is: a plugin that only waits for the restart is a note (mockup A2: hollow dot), the rest keep their severity. */
export function attentionTone(item: Pick<AttentionItem, 'kind' | 'severity'>): AttentionTone {
  return item.kind === 'pluginRestart' ? 'note' : item.severity
}

/** Counts by tone for the "Need attention" figure. */
export function toneCounts(tones: readonly AttentionTone[]): Record<AttentionTone, number> {
  const counts: Record<AttentionTone, number> = { err: 0, warn: 0, note: 0 }
  for (const t of tones) counts[t] += 1
  return counts
}

export interface RunningTask {
  id: string
  name: string
  category: string | null
  /** 0..100, null when the server reports none yet. */
  percent: number | null
  cancelling: boolean
}

/** Tasks that are running (or being cancelled), hidden ones left out, by name. */
export function runningTasks(tasks: readonly TaskInfo[] | undefined): RunningTask[] {
  return (tasks ?? [])
    .filter((t) => !t.IsHidden && t.Id && (t.State === 'Running' || t.State === 'Cancelling'))
    .map((t) => ({
      id: t.Id ?? '',
      name: t.Name ?? t.Key ?? t.Id ?? '',
      category: t.Category ?? null,
      percent: t.CurrentProgressPercentage == null ? null : Math.min(100, Math.max(0, t.CurrentProgressPercentage)),
      cancelling: t.State === 'Cancelling',
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export interface ActivityRow {
  id: number
  name: string
  detail: string | null
  date: string | null
  tone: 'neutral' | 'warn' | 'err'
  /** A failed sign-in (`AuthenticationFailed`). */
  failedSignIn: boolean
}

const SEVERITY_TONE: Record<string, ActivityRow['tone']> = { Warning: 'warn', Error: 'err', Critical: 'err' }

/** The newest entries as rows; the server already sends them newest first. */
export function activityRows(entries: readonly ActivityLogEntry[] | undefined, limit = 6): ActivityRow[] {
  return (entries ?? []).slice(0, limit).map((e, i) => ({
    id: e.Id ?? i,
    name: e.Name ?? '',
    detail: e.ShortOverview || e.Overview || null,
    date: e.Date ?? null,
    tone: (e.Severity && SEVERITY_TONE[e.Severity]) || 'neutral',
    failedSignIn: e.Type === 'AuthenticationFailed',
  }))
}

export interface HourSummary {
  /** Entries in the last hour; `capped` when every fetched entry is that recent (there may be more). */
  count: number
  capped: boolean
  failedSignIns: number
  errors: number
}

/** What the activity log says about the last hour, from the newest entries the page fetched. */
export function lastHour(entries: readonly ActivityLogEntry[] | undefined, nowMs: number): HourSummary {
  const all = entries ?? []
  const recent = all.filter((e) => {
    const t = Date.parse(e.Date ?? '')
    return !Number.isNaN(t) && nowMs - t <= 3_600_000
  })
  return {
    count: recent.length,
    capped: all.length > 0 && recent.length === all.length,
    failedSignIns: recent.filter((e) => e.Type === 'AuthenticationFailed').length,
    errors: recent.filter((e) => e.Severity === 'Error' || e.Severity === 'Critical').length,
  }
}

const SHORT_UNITS: readonly (readonly ['day' | 'hour' | 'minute' | 'second', number])[] = [
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
  ['second', 1],
]

/** A short age for a narrow time column: "3 min", "2 hr", "4 days" (the locale's short unit names). */
export function shortAge(iso: string | null | undefined, nowMs: number, locale?: string): string | null {
  if (!iso) return null
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return null
  const seconds = Math.max(0, Math.round((nowMs - then) / 1000))
  const [unit, size] = SHORT_UNITS.find(([, s]) => seconds >= s) ?? ['second', 1]
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }).format(Math.trunc(seconds / size))
}

const UNITS: readonly (readonly [Intl.RelativeTimeFormatUnit, number])[] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
  ['second', 1],
]

/** "2 minutes ago", "yesterday": relative to `nowMs`. */
export function relativeTime(iso: string | null | undefined, nowMs: number, locale?: string): string | null {
  if (!iso) return null
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return null
  const seconds = Math.round((then - nowMs) / 1000)
  const fmt = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return fmt.format(Math.trunc(seconds / size), unit)
  }
  return fmt.format(0, 'second')
}

/** "16:20" or "1:02:03" for a position in ticks. */
export function clockText(ticks: number | null | undefined): string {
  const total = Math.max(0, Math.floor(ticksToMs(ticks) / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const two = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`
}

/** How far the server has converted, in ticks of the runtime (null without a runtime or a completion figure). */
export function convertedTicks(row: NowPlayingRow): number | null {
  const pct = row.transcode?.completionPercent
  if (pct == null || row.runtimeTicks == null) return null
  return Math.round((row.runtimeTicks * pct) / 100)
}

export type ReasonPart = 'video' | 'audio' | 'container' | 'subtitle' | 'other'

/** Every reason the server can send (SDK 1.0.2 / server 12.3); `web_admin_overview_reason_<name>` holds each text. */
export const KNOWN_REASONS = [
  'ContainerNotSupported',
  'VideoCodecNotSupported',
  'AudioCodecNotSupported',
  'SubtitleCodecNotSupported',
  'AudioIsExternal',
  'SecondaryAudioNotSupported',
  'VideoProfileNotSupported',
  'VideoLevelNotSupported',
  'VideoResolutionNotSupported',
  'VideoBitDepthNotSupported',
  'VideoFramerateNotSupported',
  'RefFramesNotSupported',
  'AnamorphicVideoNotSupported',
  'InterlacedVideoNotSupported',
  'AudioChannelsNotSupported',
  'AudioProfileNotSupported',
  'AudioSampleRateNotSupported',
  'AudioBitDepthNotSupported',
  'ContainerBitrateExceedsLimit',
  'VideoBitrateNotSupported',
  'AudioBitrateNotSupported',
  'UnknownVideoStreamInfo',
  'UnknownAudioStreamInfo',
  'DirectPlayError',
  'VideoRangeTypeNotSupported',
  'VideoCodecTagNotSupported',
  'StreamCountExceedsLimit',
  'VideoRotationNotSupported',
] as const

export interface ReasonRow {
  reason: string
  part: ReasonPart
  /** i18n key of the sentence; null for a reason this client does not know (the raw name is shown). */
  textKey: string | null
}

const known = new Set<string>(KNOWN_REASONS)

export function reasonPart(reason: string): ReasonPart {
  if (reason.startsWith('Subtitle')) return 'subtitle'
  if (reason.startsWith('Container')) return 'container'
  if (reason.startsWith('Audio') || reason === 'SecondaryAudioNotSupported' || reason === 'UnknownAudioStreamInfo') return 'audio'
  if (
    reason.startsWith('Video') ||
    reason === 'RefFramesNotSupported' ||
    reason === 'AnamorphicVideoNotSupported' ||
    reason === 'InterlacedVideoNotSupported' ||
    reason === 'UnknownVideoStreamInfo'
  )
    return 'video'
  return 'other'
}

/** The parts a transcoding session converts, in table order: from its reasons, else from the copied/converted flags. */
export function convertedParts(transcode: {
  reasons: readonly string[]
  isVideoDirect: boolean | null
  isAudioDirect: boolean | null
}): ReasonPart[] {
  const fromReasons = [...new Set(reasonRows(transcode.reasons).map((r) => r.part))]
  if (fromReasons.length > 0) return fromReasons
  const parts: ReasonPart[] = []
  if (transcode.isVideoDirect === false) parts.push('video')
  if (transcode.isAudioDirect === false) parts.push('audio')
  return parts
}

/** Reasons of a transcoding session as table rows: video first, then audio, container, subtitles, other. */
export function reasonRows(reasons: readonly string[]): ReasonRow[] {
  const order: ReasonPart[] = ['video', 'audio', 'container', 'subtitle', 'other']
  return [...new Set(reasons)]
    .map((reason) => ({
      reason,
      part: reasonPart(reason),
      textKey: known.has(reason) ? `web_admin_overview_reason_${reason}` : null,
    }))
    .sort((a, b) => order.indexOf(a.part) - order.indexOf(b.part))
}

/** Badge text key of an attention row, by what it is about. */
export function attentionTagKey(kind: AttentionKind | 'signIn'): string {
  switch (kind) {
    case 'restart':
      return 'web_admin_overview_tag_restart'
    case 'taskFailed':
      return 'web_admin_overview_tag_task'
    case 'diskFull':
      return 'web_admin_overview_tag_storage'
    case 'pluginRestart':
    case 'pluginBroken':
      return 'web_admin_overview_tag_plugin'
    case 'updateAvailable':
      return 'web_admin_overview_tag_update'
    case 'signIn':
      return 'web_admin_overview_tag_signin'
  }
}

export interface FailedSignIns {
  count: number
  /** Name of the newest failed entry ("Failed login attempt from <name>"). */
  latest: string
  /** Its date (ISO). */
  latestDate: string | null
}

/** Failed sign-ins (`Type === 'AuthenticationFailed'`) newer than `windowMs` (7 days); `nowMs` is passed in. Null when there are none. */
export function failedSignIns(
  entries: readonly ActivityLogEntry[] | undefined,
  nowMs: number,
  windowMs = FAILED_SIGNIN_WINDOW_MS,
): FailedSignIns | null {
  const recent = (entries ?? []).filter((e) => {
    if (e.Type !== 'AuthenticationFailed' || !e.Date) return false
    const t = Date.parse(e.Date)
    return !Number.isNaN(t) && nowMs - t <= windowMs
  })
  if (recent.length === 0) return null
  const newest = recent.reduce((a, b) => (Date.parse(b.Date ?? '') > Date.parse(a.Date ?? '') ? b : a))
  return { count: recent.length, latest: newest.Name ?? '', latestDate: newest.Date ?? null }
}

export interface IdleSession {
  sessionId: string
  userId: string
  userName: string
  client: string | null
  deviceName: string | null
  lastActivity: string | null
  supportsRemoteControl: boolean
  canMessage: boolean
}

/** Signed-in sessions of a user that play nothing, in the live-session order (person, device, id: it does not move with activity). */
export function idleSessions(sessions: readonly SessionInfoDto[] | undefined): IdleSession[] {
  return idleList(sessions).sort(sessionOrder)
}

function idleList(sessions: readonly SessionInfoDto[] | undefined): IdleSession[] {
  return (sessions ?? []).flatMap((s) =>
    !s.NowPlayingItem && s.Id && s.UserId && s.UserName && !/^0+$/.test(s.UserId)
      ? [
          {
            sessionId: s.Id,
            userId: s.UserId,
            userName: s.UserName,
            client: s.Client ?? null,
            deviceName: s.DeviceName ?? null,
            lastActivity: s.LastActivityDate ?? null,
            supportsRemoteControl: s.SupportsRemoteControl === true,
            canMessage: s.SupportsRemoteControl === true && (s.SupportedCommands ?? []).some((c) => String(c) === 'DisplayMessage'),
          },
        ]
      : [],
  )
}
