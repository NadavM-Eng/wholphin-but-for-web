// The Overview's chart filters (period: ?days=7 or a custom ?from=…&to=…; library; people: ?person=a,b or ?except=a,b), kept in the address so Back and a reload keep them.
import { useCallback } from 'react'
import { useSearchParams } from 'react-router'
import { dayKey, daysBetween, parseDayKey } from '../ui/calendar'
import { parsePeople, peopleParams, type PeopleChoice } from '../ui/peopleChoice'
import { addDays } from './statsModel'

/** The periods the filter offers, in days. */
export const PERIODS = [7, 30, 90] as const
export const DEFAULT_PERIOD = 30

export interface OverviewFilters {
  days: number
  /** The last day of a custom range (local midnight); null: the period ends today. */
  end: number | null
  libraryId: string | null
  people: PeopleChoice
}

/** Reads the filters from search params; anything unknown falls back to the default. */
export function parseFilters(params: URLSearchParams): OverviewFilters {
  const id = (v: string | null) => (v && /^[0-9a-f]{32}$/.test(v) ? v : null)
  const rest = { libraryId: id(params.get('library')), people: parsePeople(params.get('person'), params.get('except')) }
  const from = parseDayKey(params.get('from'))
  const to = parseDayKey(params.get('to'))
  if (from != null && to != null && from <= to) return { days: daysBetween(from, to), end: to, ...rest }
  const d = Number(params.get('days'))
  const days = (PERIODS as readonly number[]).includes(d) ? d : DEFAULT_PERIOD
  return { days, end: null, ...rest }
}

export function useOverviewFilters(): [OverviewFilters, (next: Partial<OverviewFilters>) => void] {
  const [params, setParams] = useSearchParams()
  const filters = parseFilters(params)
  const set = useCallback(
    (next: Partial<OverviewFilters>) => {
      setParams(
        (prev) => {
          const cur = parseFilters(prev)
          const merged = { ...cur, ...next }
          const out = new URLSearchParams(prev)
          const put = (key: string, value: string | null) => (value ? out.set(key, value) : out.delete(key))
          const custom = merged.end != null
          put('days', custom || merged.days === DEFAULT_PERIOD ? null : String(merged.days))
          put('from', custom ? dayKey(addDays(merged.end!, -(merged.days - 1))) : null)
          put('to', custom ? dayKey(merged.end!) : null)
          put('library', merged.libraryId)
          const pp = peopleParams(merged.people)
          put('person', pp.only)
          put('except', pp.except)
          return out
        },
        { replace: true },
      )
    },
    [setParams],
  )
  return [filters, set]
}
