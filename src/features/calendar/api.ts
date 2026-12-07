// Calls to the Jellyfin Enhanced plugin's calendar endpoints (on the session's own axios instance) and the user's Seerr requests, as TanStack Query hooks.
import type { Api } from '@jellyfin/sdk'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { qk } from '../../api/queryKeys'
import { useSeerrKey, useSeerrSession } from '../../api/seerr'
import { seerrFetch } from '../../api/seerr/client'
import type { RequestPage } from '../../api/seerr/types'
import { useApi, useSession } from '../../api/session'
import type { DayRange } from './calendarDates'
import type { LookupFn, ProviderLookup } from './playTarget'
import type { CalendarEvent, CalendarResponse, CalendarSourceError, EnhancedPublicConfig } from './types'

const BASE = '/JellyfinEnhanced'

function httpStatus(err: unknown): number | undefined {
  const r = (err as { response?: { status?: unknown } } | null)?.response
  return typeof r?.status === 'number' ? r.status : undefined
}

/** `GET /JellyfinEnhanced/public-config`. Null when the plugin is not installed (404). */
export async function fetchEnhancedConfig(api: Api, signal?: AbortSignal): Promise<EnhancedPublicConfig | null> {
  try {
    const res = await api.axiosInstance.request<EnhancedPublicConfig>({
      ...plainGet(api, `${BASE}/public-config`),
      signal,
    })
    return res.data && typeof res.data === 'object' ? res.data : null
  } catch (err) {
    if (httpStatus(err) === 404) return null
    throw err
  }
}

/**
 * One GET on the session's own axios instance, base path and token (the pattern of src/features/admin/api/raw.ts):
 * plugin endpoints are not in the SDK. The token goes in the Authorization header, never in the URL.
 */
function plainGet(api: Api, url: string, params?: Record<string, string>) {
  return { baseURL: api.basePath, method: 'GET' as const, url, params, headers: { Authorization: api.authorizationHeader } }
}

function asEvents(v: unknown): CalendarEvent[] {
  if (!Array.isArray(v)) return []
  return v.filter(
    (e): e is CalendarEvent =>
      !!e && typeof e === 'object' && typeof (e as CalendarEvent).id === 'string' && typeof (e as CalendarEvent).releaseDate === 'string',
  )
}

/** `GET /JellyfinEnhanced/arr/calendar?start&end`: local midnight of the first day and the last millisecond of the last, as UTC. */
export async function fetchCalendar(api: Api, range: DayRange, signal?: AbortSignal): Promise<CalendarResponse> {
  const res = await api.axiosInstance.request<Partial<CalendarResponse>>({
    ...plainGet(api, `${BASE}/arr/calendar`, { start: range.start.toISOString(), end: range.end.toISOString() }),
    signal,
  })
  const data = res.data ?? {}
  return {
    events: asEvents(data.events),
    errors: Array.isArray(data.errors) ? (data.errors as CalendarSourceError[]) : [],
  }
}

/**
 * `GET /JellyfinEnhanced/items/by-providers?providers[X]=..&types=..`: a bare JSON string (the Jellyfin id) or 400
 * when nothing visible matches, which is a miss here.
 */
export async function lookupByProviders(api: Api, q: ProviderLookup): Promise<string | null> {
  const params: Record<string, string> = { types: q.types }
  for (const [k, v] of Object.entries(q.providers)) if (v) params[`providers[${k}]`] = v
  try {
    const res = await api.axiosInstance.request<unknown>(plainGet(api, `${BASE}/items/by-providers`, params))
    return typeof res.data === 'string' && /^[0-9a-f-]{32,36}$/i.test(res.data) ? res.data : null
  } catch (err) {
    const s = httpStatus(err)
    if (s === 400 || s === 404) return null
    throw err
  }
}

// ---- hooks ---------------------------------------------------------------------------------------

export const calendarKeys = {
  config: () => qk('enhanced', 'publicConfig'),
  events: (range: DayRange) => qk('calendar', 'events', range.start.toISOString(), range.end.toISOString()),
  lookup: (q: ProviderLookup) => qk('enhanced', 'byProviders', q.types, q.providers),
}

/**
 * The plugin's public settings, once per session. `data` is null when the plugin is not installed. Shared by the
 * drawer entry and the page.
 */
export function useEnhancedConfig() {
  const api = useApi()
  const session = useSession()
  return useQuery({
    queryKey: calendarKeys.config(),
    enabled: !!session,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    retry: false,
    queryFn: ({ signal }) => fetchEnhancedConfig(api, signal),
  })
}

/** True when the plugin answers and its admin turned the calendar page on (the drawer shows the entry then). */
export function useCalendarEnabled(): boolean {
  const { data } = useEnhancedConfig()
  return data?.CalendarPageEnabled === true
}

/**
 * The events of one fetch range (see `fetchRange`). Each range is its own cache entry; the server asks every
 * instance live (up to 15 s each), so answers stay fresh for a few minutes and the previous range stays on screen
 * while the next one loads.
 */
export function useCalendarEvents(range: DayRange, enabled = true) {
  const api = useApi()
  return useQuery<CalendarResponse>({
    queryKey: calendarKeys.events(range),
    enabled,
    staleTime: 5 * 60_000,
    placeholderData: (prev) => prev,
    queryFn: ({ signal }) => fetchCalendar(api, range, signal),
  })
}

/** Pages of the user's own Seerr requests asked at most (100 each). */
const MAX_REQUEST_PAGES = 20

/**
 * The signed-in Seerr user's own requests as `tv:<tmdbId>` / `movie:<tmdbId>`, through our Seerr client (not the
 * plugin's `arr/requests`, which needs the plugin to have linked the user). Disabled when Seerr is not linked.
 */
export function useMyRequestKeys() {
  const seerr = useSeerrSession()
  const key = useSeerrKey()
  const seerrUserId = seerr.user?.id ?? null
  return useQuery({
    queryKey: key('calendarRequestKeys', seerrUserId),
    enabled: seerr.active && seerrUserId != null,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }): Promise<ReadonlySet<string>> => {
      const out = new Set<string>()
      for (let page = 0; page < MAX_REQUEST_PAGES; page++) {
        const res = await seerrFetch<RequestPage>('/request', {
          signal,
          query: { take: 100, skip: page * 100, filter: 'all', sort: 'added', requestedBy: seerrUserId },
        })
        for (const r of res.results ?? []) {
          const id = r.media?.tmdbId
          if (id != null && (r.type === 'movie' || r.type === 'tv')) out.add(`${r.type}:${id}`)
        }
        const pages = res.pageInfo?.pages ?? 1
        if (page + 1 >= pages) break
      }
      return out
    },
  })
}

/** A `LookupFn` for `resolvePlayTarget`, cached per set of ids for the session. */
export function useProviderLookup(): LookupFn {
  const api = useApi()
  const client = useQueryClient()
  return useCallback(
    (q: ProviderLookup) =>
      client.fetchQuery({ queryKey: calendarKeys.lookup(q), staleTime: 30 * 60_000, queryFn: () => lookupByProviders(api, q) }),
    [api, client],
  )
}
