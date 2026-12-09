// Seerr reads of the Request content page: the search (films and shows, with their media status), the person's own requests, one title's details (shared with Discover's cache) and the person's quota.
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  fromSearch,
  isAuthError,
  seerrApi,
  seerrRead,
  useSeerrImageContext,
  useSeerrKey,
  useSeerrSession,
  type DiscoverItem,
  type MediaInfo,
  type MediaRequest,
  type MovieDetails,
  type SeerrQuota,
  type TvDetails,
} from '../../api/seerr'
import { verifySeerrSession } from '../../api/seerr/session'

/** A 401/403 re-checks the Seerr session, which may turn the page to "connect again" (as Discover's queries do). */
async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (isAuthError(e)) void verifySeerrSession()
    throw e
  }
}

/** A film or a show found by the search: the Discover item plus Seerr's media record (status, seasons). */
export interface FoundTitle extends DiscoverItem {
  type: 'movie' | 'tv'
  mediaInfo: MediaInfo | null
}

/** `GET /search` page 1, films and shows only (people are left out). The previous results stay while the next load. */
export function useRequestSearch(query: string) {
  const { active } = useSeerrSession()
  const key = useSeerrKey()
  const ctx = useSeerrImageContext()
  const q = query.trim()
  return useQuery({
    queryKey: key('requestSearch', q),
    enabled: active && q.length > 0,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      guard(async (): Promise<FoundTitle[]> =>
        ((await seerrRead.search(q, 1, { signal })).results ?? [])
          .filter((r) => r.mediaType === 'movie' || r.mediaType === 'tv')
          .map((r) => ({ ...fromSearch(ctx, r), type: r.mediaType as 'movie' | 'tv', mediaInfo: r.mediaInfo ?? null })),
      ),
  })
}

/** How many of the person's own requests "Your requests" lists (newest first). */
export const MY_REQUESTS_TAKE = 50

/** The person's own requests (`GET /request?requestedBy=me`), newest first, every status. */
export function useMyRequests() {
  const { active, user } = useSeerrSession()
  const key = useSeerrKey()
  return useQuery({
    queryKey: key('myRequests'),
    enabled: active && user != null,
    staleTime: 30_000,
    queryFn: ({ signal }) =>
      guard(async (): Promise<MediaRequest[]> => {
        const page = await seerrRead.requests({
          signal,
          query: { take: MY_REQUESTS_TAKE, skip: 0, filter: 'all', sort: 'added', requestedBy: user!.id },
        })
        // Seerr answers a manager with everyone's requests when it ignores requestedBy (older versions): keep the person's own.
        return (page.results ?? []).filter((r) => r.requestedBy?.id == null || r.requestedBy.id === user!.id)
      }),
  })
}

/**
 * One title's Seerr details. Same key and data as Discover's `useMovieDetails` / `useTvDetails`, so the two share the
 * cache; here they count as fresh for 5 minutes (a list of rows must not refetch them all on every focus).
 */
export function useTitleDetails<K extends 'movie' | 'tv'>(type: K, id: number | null, enabled = true) {
  const { active } = useSeerrSession()
  const key = useSeerrKey()
  return useQuery({
    queryKey: key(type, id),
    enabled: active && enabled && id != null,
    staleTime: 5 * 60_000,
    queryFn: ({ signal }) =>
      guard(
        (): Promise<K extends 'movie' ? MovieDetails : TvDetails> =>
          (type === 'movie' ? seerrRead.movie(id!, { signal }) : seerrRead.tv(id!, { signal })) as Promise<
            K extends 'movie' ? MovieDetails : TvDetails
          >,
      ),
  })
}

/** The person's request limits; a failure counts as "no limits shown" (the line is a hint, never a blocker). */
export function useQuota() {
  const { active, user } = useSeerrSession()
  const key = useSeerrKey()
  return useQuery({
    queryKey: key('quota'),
    enabled: active && user != null,
    staleTime: 60_000,
    retry: false,
    queryFn: async ({ signal }): Promise<SeerrQuota | null> => {
      try {
        return await seerrApi.quota(user!.id, { signal })
      } catch {
        return null
      }
    },
  })
}
