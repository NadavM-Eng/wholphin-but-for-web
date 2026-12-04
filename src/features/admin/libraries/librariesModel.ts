// Pure helpers of the Libraries pages: the scan task, its schedule and last run, a library's type name and folder summary.
import type { LibraryOptions, LibraryOptionsResultDto, TaskInfo, TaskTriggerInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { ticksToMs } from '../api/ticks'

/** The server's "Scan media library" task. */
export const SCAN_TASK_KEY = 'RefreshLibrary'

export function scanTask(tasks: readonly TaskInfo[] | undefined): TaskInfo | null {
  return (tasks ?? []).find((t) => t.Key === SCAN_TASK_KEY) ?? null
}

export type ScheduleLine = { key: string; count?: number; p1?: string }

/** The task's triggers in words: "Every 12 hours", "Daily at 03:00", "When the server starts"... */
export function scheduleLines(triggers: readonly TaskTriggerInfo[] | null | undefined): ScheduleLine[] {
  const out: ScheduleLine[] = []
  for (const tr of triggers ?? []) {
    switch (tr.Type) {
      case 'IntervalTrigger': {
        const hours = Math.max(1, Math.round(ticksToMs(tr.IntervalTicks ?? 0) / 3_600_000))
        out.push({ key: 'web_admin_libraries_every_hours', count: hours })
        break
      }
      case 'DailyTrigger': {
        const min = Math.round(ticksToMs(tr.TimeOfDayTicks ?? 0) / 60_000)
        out.push({ key: 'web_admin_libraries_daily_at', p1: `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}` })
        break
      }
      case 'StartupTrigger':
        out.push({ key: 'web_admin_libraries_on_startup' })
        break
      case 'WeeklyTrigger':
        out.push({ key: 'web_admin_libraries_weekly' })
        break
    }
  }
  return out
}

/** Minutes a run took, rounded up to at least 1; null without both times. */
export function runMinutes(start: string | null | undefined, end: string | null | undefined): number | null {
  if (!start || !end) return null
  const ms = Date.parse(end) - Date.parse(start)
  if (!Number.isFinite(ms) || ms < 0) return null
  return Math.max(1, Math.round(ms / 60_000))
}

/** Content types a new library can have, in the order the dialog offers them (design P-AddLibrary). */
export const NEW_LIBRARY_TYPES = ['movies', 'tvshows', 'music', 'books', 'homevideos', 'musicvideos', 'mixed'] as const
export type NewLibraryType = (typeof NEW_LIBRARY_TYPES)[number]

/** The i18n key of a content type's name. */
export function typeKey(type: string | null | undefined): string {
  const known = ['movies', 'tvshows', 'music', 'books', 'homevideos', 'musicvideos', 'mixed', 'boxsets', 'playlists']
  return `web_admin_libraries_type_${type && known.includes(type) ? type : 'unknown'}`
}


const enabledNames = (list: readonly { Name?: string | null; DefaultEnabled?: boolean }[] | null | undefined) => (list ?? []).filter((x) => x.Name && x.DefaultEnabled).map((x) => x.Name!)
const allNames = (list: readonly { Name?: string | null }[] | null | undefined) => (list ?? []).filter((x) => x.Name).map((x) => x.Name!)

/**
 * A new library's options from what the server offers for its type (`/Libraries/AvailableOptions?isNewLibrary=true`):
 * the fetchers and savers that are on by default, in the server's order, and the default image limits; real-time
 * monitoring on, as in the stock dashboard. Everything else keeps the server's own defaults.
 */
export function defaultLibraryOptions(available: LibraryOptionsResultDto | undefined): LibraryOptions {
  const off = (list: readonly { Name?: string | null; DefaultEnabled?: boolean }[] | null | undefined) => (list ?? []).filter((x) => x.Name && !x.DefaultEnabled).map((x) => x.Name!)
  return {
    Enabled: true,
    EnableRealtimeMonitor: true,
    MetadataSavers: enabledNames(available?.MetadataSavers),
    DisabledLocalMetadataReaders: off(available?.MetadataReaders),
    LocalMetadataReaderOrder: allNames(available?.MetadataReaders),
    DisabledSubtitleFetchers: off(available?.SubtitleFetchers),
    SubtitleFetcherOrder: allNames(available?.SubtitleFetchers),
    DisabledMediaSegmentProviders: off(available?.MediaSegmentProviders),
    MediaSegmentProviderOrder: allNames(available?.MediaSegmentProviders),
    DisabledLyricFetchers: off(available?.LyricFetchers),
    LyricFetcherOrder: allNames(available?.LyricFetchers),
    TypeOptions: (available?.TypeOptions ?? []).map((t) => ({
      Type: t.Type,
      MetadataFetchers: enabledNames(t.MetadataFetchers),
      MetadataFetcherOrder: allNames(t.MetadataFetchers),
      ImageFetchers: enabledNames(t.ImageFetchers),
      ImageFetcherOrder: allNames(t.ImageFetchers),
      ImageOptions: t.DefaultImageOptions ?? [],
    })),
  }
}

/** A provider list for one kind of setting: the server's names in the saved order (unknown saved names dropped, new ones last), each with its on/off state. */
export function orderedProviders(available: readonly string[], order: readonly string[] | null | undefined, isOn: (name: string) => boolean): { name: string; on: boolean }[] {
  const known = new Set(available)
  const ordered = [...(order ?? []).filter((n) => known.has(n)), ...available.filter((n) => !(order ?? []).includes(n))]
  return [...new Set(ordered)].map((name) => ({ name, on: isOn(name) }))
}
