// The Overview's chart filters (period, library, person), kept in the address so Back and a reload keep them.
import { useCallback } from 'react'
import { useSearchParams } from 'react-router'

/** The periods the filter offers, in days. */
export const PERIODS = [7, 30, 90] as const
export const DEFAULT_PERIOD = 30

export interface OverviewFilters {
  days: number
  libraryId: string | null
  userId: string | null
}

/** Reads the filters from search params; anything unknown falls back to the default. */
export function parseFilters(params: URLSearchParams): OverviewFilters {
  const d = Number(params.get('days'))
  const days = (PERIODS as readonly number[]).includes(d) ? d : DEFAULT_PERIOD
  const id = (v: string | null) => (v && /^[0-9a-f]{32}$/.test(v) ? v : null)
  return { days, libraryId: id(params.get('library')), userId: id(params.get('person')) }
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
          put('days', merged.days === DEFAULT_PERIOD ? null : String(merged.days))
          put('library', merged.libraryId)
          put('person', merged.userId)
          return out
        },
        { replace: true },
      )
    },
    [setParams],
  )
  return [filters, set]
}
