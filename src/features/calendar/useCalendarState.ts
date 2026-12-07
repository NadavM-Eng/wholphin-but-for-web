// The calendar page's state: view and day from the address (falling back to the remembered view and today), and the filter preferences of the user.
import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { setPref, usePrefs } from '../../stores/preferences'
import { dayKey, fromDayKey } from './calendarDates'
import { CALENDAR_VIEWS, type CalendarFilter, type CalendarView, type FilterMode, type FilterState } from './types'

const isView = (v: string | null): v is CalendarView => !!v && (CALENDAR_VIEWS as readonly string[]).includes(v)

/** A `YYYY-MM-DD` that names a real day, or null. */
export function parseDayParam(v: string | null): Date | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
  const d = fromDayKey(v)
  return Number.isNaN(d.getTime()) || dayKey(d) !== v ? null : d
}

export interface CalendarState {
  view: CalendarView
  anchor: Date
  filters: FilterState
  collapse: boolean
  setView: (v: CalendarView) => void
  /** Moves to another day (replaces the history entry, so Back leaves the page instead of walking through months). */
  setAnchor: (d: Date) => void
  /** A view and a day at once (the day number opens that day in Day view). */
  go: (v: CalendarView, d: Date) => void
  toggleChip: (c: CalendarFilter) => void
  setMode: (m: FilterMode) => void
  setNot: (v: boolean) => void
  setCollapse: (v: boolean) => void
  setShowUnmonitored: (v: boolean) => void
  clearFilters: () => void
  /** "Clear all" in the filter panel: every filter back to its default. */
  clearAll: () => void
}

/** `today` comes from useToday (the caller keeps one clock for the page). */
export function useCalendarState(today: Date): CalendarState {
  const [params, setParams] = useSearchParams()
  const remembered = usePrefs('webCalendarView')
  const chips = usePrefs('webCalendarFilters')
  const mode = usePrefs('webCalendarFilterMode')
  const not = usePrefs('webCalendarFilterNot')
  const collapse = usePrefs('webCalendarCollapseEpisodes')
  const showUnmonitored = usePrefs('webCalendarShowUnmonitored')

  const rawView = params.get('view')
  const view: CalendarView = isView(rawView) ? rawView : remembered
  const rawDate = params.get('date')
  const anchorKey = parseDayParam(rawDate) ? (rawDate as string) : dayKey(today)
  const anchor = useMemo(() => fromDayKey(anchorKey), [anchorKey])

  const write = useCallback(
    (v: CalendarView, d: string) => setParams({ view: v, date: d }, { replace: true, preventScrollReset: true }),
    [setParams],
  )

  // AND needs two ticks (spec): with fewer it behaves as OR
  const filters = useMemo<FilterState>(
    () => ({ chips, mode: chips.length < 2 ? 'any' : mode, not, showUnmonitored }),
    [chips, mode, not, showUnmonitored],
  )

  return {
    view,
    anchor,
    filters,
    collapse,
    setView: (v) => {
      setPref('webCalendarView', v)
      write(v, anchorKey)
    },
    setAnchor: (d) => write(view, dayKey(d)),
    go: (v, d) => {
      setPref('webCalendarView', v)
      write(v, dayKey(d))
    },
    toggleChip: (c) => setPref('webCalendarFilters', chips.includes(c) ? chips.filter((x) => x !== c) : [...chips, c]),
    setMode: (m) => setPref('webCalendarFilterMode', m),
    setNot: (v) => setPref('webCalendarFilterNot', v),
    setCollapse: (v) => setPref('webCalendarCollapseEpisodes', v),
    setShowUnmonitored: (v) => setPref('webCalendarShowUnmonitored', v),
    clearFilters: () => {
      setPref('webCalendarFilters', [])
      setPref('webCalendarFilterNot', false)
    },
    clearAll: () => {
      setPref('webCalendarFilters', [])
      setPref('webCalendarFilterNot', false)
      setPref('webCalendarFilterMode', 'any')
      setPref('webCalendarCollapseEpisodes', true)
      setPref('webCalendarShowUnmonitored', false)
    },
  }
}
