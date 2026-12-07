// The Overview's chart figures for the current filters: reads the events, the libraries and people, looks up the played items' libraries, builds the numbers once for every chart, and reads the events again when the server reports new activity (at most once a minute).
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef } from 'react'
import { adminKey } from '../api/keys'
import { useFailedSignIns } from '../api/queries'
import { useItemLibraries, useStatsEvents, useStatsLibraries, useStatsUsers, type StatsEvents } from '../api/statsQueries'
import { buildStats, type LibraryRef, type Stats } from './statsModel'
import { useNow } from './useNow'
import { useOverviewFilters, type OverviewFilters } from './useOverviewFilters'

export interface OverviewStats {
  filters: OverviewFilters
  setFilters: (next: Partial<OverviewFilters>) => void
  /** Null while the first answer is on its way. */
  stats: Stats | null
  events: StatsEvents | undefined
  isPending: boolean
  isError: boolean
  /** A new answer is on its way (the old figures stay up meanwhile). */
  isFetching: boolean
  retry: () => void
  libraries: LibraryRef[]
  users: LibraryRef[]
  librariesFailed: boolean
}

export function useOverviewStats(): OverviewStats {
  const [filters, setFilters] = useOverviewFilters()
  const events = useStatsEvents(filters.days, filters.end)
  const libs = useStatsLibraries()
  const users = useStatsUsers()
  const items = useItemLibraries(events.data?.plays, libs.data, true)
  const now = useNow()
  const client = useQueryClient()

  const stats = useMemo(() => {
    const e = events.data
    if (!e) return null
    return buildStats({
      source: e.source,
      plays: e.plays,
      signIns: e.signIns,
      days: filters.days,
      // a custom range ends on its last day
      nowMs: filters.end ?? now,
      userId: null,
      people: filters.people,
      libraryId: filters.libraryId,
      libraryOf: items.libraryOf,
      libraries: libs.data ?? [],
      coveredFromMs: e.coveredFromMs,
    })
    // `now` moves each minute; the day buckets follow it
  }, [events.data, filters.days, filters.end, filters.people, filters.libraryId, items.libraryOf, libs.data, now])

  // A socket ActivityLogEntry message refetches the activity reads (adminSocket); the sign-ins read is one of them, so
  // its update time says "something happened": read the chart events again, at most once a minute.
  const activityAt = useFailedSignIns().dataUpdatedAt
  const lastRead = useRef(0)
  useEffect(() => {
    if (!activityAt || !events.dataUpdatedAt) return
    if (activityAt - Math.max(events.dataUpdatedAt, lastRead.current) < 60_000) return
    lastRead.current = activityAt
    void client.invalidateQueries({ queryKey: adminKey('stats', 'events') })
  }, [activityAt, events.dataUpdatedAt, client])

  return {
    filters,
    setFilters,
    stats,
    events: events.data,
    isPending: events.isPending,
    isError: events.isError && !events.data,
    isFetching: events.isFetching || items.isFetching,
    retry: () => void events.refetch(),
    libraries: libs.data ?? [],
    users: users.data ?? [],
    librariesFailed: libs.isError || items.isError,
  }
}
