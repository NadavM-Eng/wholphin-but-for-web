// The Overview's chart figures for the current filters: reads the events, the libraries and people, looks up the played items' libraries, and builds the numbers once for every chart.
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import { adminKey } from '../api/keys'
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
  /** Reads everything again (the Refresh button). */
  refresh: () => void
  libraries: LibraryRef[]
  users: LibraryRef[]
  librariesFailed: boolean
}

export function useOverviewStats(): OverviewStats {
  const [filters, setFilters] = useOverviewFilters()
  const events = useStatsEvents(filters.days)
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
      nowMs: now,
      userId: filters.userId,
      libraryId: filters.libraryId,
      libraryOf: items.libraryOf,
      libraries: libs.data ?? [],
      coveredFromMs: e.coveredFromMs,
    })
    // `now` moves each minute; the day buckets follow it
  }, [events.data, filters.days, filters.userId, filters.libraryId, items.libraryOf, libs.data, now])

  const refresh = useCallback(() => {
    void client.invalidateQueries({ queryKey: adminKey('stats') })
    void client.invalidateQueries({ queryKey: adminKey('sessions') })
    void client.invalidateQueries({ queryKey: adminKey('tasks') })
    void client.invalidateQueries({ queryKey: adminKey('system') })
    void client.invalidateQueries({ queryKey: adminKey('plugins') })
  }, [client])

  return {
    filters,
    setFilters,
    stats,
    events: events.data,
    isPending: events.isPending,
    isError: events.isError && !events.data,
    isFetching: events.isFetching || items.isFetching,
    retry: () => void events.refetch(),
    refresh,
    libraries: libs.data ?? [],
    users: users.data ?? [],
    librariesFailed: libs.isError || items.isError,
  }
}
