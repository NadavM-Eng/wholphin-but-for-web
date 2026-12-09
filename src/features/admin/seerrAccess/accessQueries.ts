// The admin panel's reads for Seerr access: the connection, and the people waiting to be allowed to request content, read again on every change its live channel reports and every minute while that channel is down.
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { seerrAccessApi, seerrServerMode, type AccessRow, type SeerrAccessAdminApi, type SeerrConnection } from '../../../api/seerrAccess'
import { adminKey } from '../api/keys'
import { createLiveChannel } from '../signups/signupLive'
import { errorCode } from './accessModel'

/**
 * The admin side of Seerr access, or null where this deployment has none: our server's Seerr mode (/config.json
 * `seerrServer`, SEERR_SERVER_MODE), or the development mock. Without it nothing is asked, so a server without the
 * routes sees no 404s.
 */
export function accessAdminApi(): SeerrAccessAdminApi | null {
  return seerrServerMode() ? seerrAccessApi.admin : null
}

/** The poll while the live channel is down (as the sign-up list). */
const POLL_MS = 60_000

export const accessKeys = {
  all: () => adminKey('seerrAccess'),
  connection: () => adminKey('seerrAccess', 'connection'),
  list: () => adminKey('seerrAccess', 'list'),
  decided: () => adminKey('seerrAccess', 'decided'),
}

/** The server has no Seerr access routes (404): the feature is off there, not broken. */
const absent = (e: unknown) => errorCode(e) === 'not_found'

/** The Seerr connection, or null where the server has no Seerr access at all. */
export function useSeerrConnection() {
  const api = accessAdminApi()
  return useQuery({
    queryKey: accessKeys.connection(),
    queryFn: async (): Promise<SeerrConnection | null> => {
      try {
        return await api!.getConnection()
      } catch (e) {
        if (absent(e)) return null
        throw e
      }
    },
    enabled: api != null,
    // the state can change outside this panel (the key in Seerr, Seerr down): read again whenever a page shows it
    staleTime: 0,
  })
}

const live = createLiveChannel()

/** The people waiting for a decision (decided asks leave the list; the server keeps them 30 days). Null where the feature is off. */
export function useAccessRows() {
  const api = accessAdminApi()
  const up = live.useUp()
  return useQuery({
    queryKey: accessKeys.list(),
    queryFn: async (): Promise<AccessRow[] | null> => {
      try {
        return await api!.list(['waiting'])
      } catch (e) {
        if (absent(e)) return null
        throw e
      }
    },
    enabled: api != null,
    refetchInterval: up ? false : POLL_MS,
    refetchIntervalInBackground: false,
    staleTime: 10_000,
  })
}

/** What a change on the live channel reads again: the waiting list (the badge comes from it) and the decided one. */
function refetchAccess(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: accessKeys.list() })
  void qc.invalidateQueries({ queryKey: accessKeys.decided() })
}

/**
 * Everyone who got Seerr access through us, or was declined (security review: who gave it is visible), newest
 * decision first; the server drops them after 30 days. Null where the feature is off.
 */
export function useDecidedAccess() {
  const api = accessAdminApi()
  const up = live.useUp()
  return useQuery({
    queryKey: accessKeys.decided(),
    queryFn: async (): Promise<AccessRow[] | null> => {
      try {
        return await api!.list(['approved', 'declined'])
      } catch (e) {
        if (absent(e)) return null
        throw e
      }
    },
    enabled: api != null,
    refetchInterval: up ? false : POLL_MS,
    refetchIntervalInBackground: false,
    staleTime: 10_000,
  })
}

/** Keeps the access list's live channel open while the calling component shows it. */
export function useAccessLive(): void {
  const api = accessAdminApi()
  live.useLive(api != null, api?.events, refetchAccess)
}

/** After a decision or a key change: read the list and the connection again. */
export function useRefreshAccess(): () => Promise<void> {
  const qc = useQueryClient()
  return useCallback(async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: accessKeys.list() }),
      qc.invalidateQueries({ queryKey: accessKeys.decided() }),
      qc.invalidateQueries({ queryKey: accessKeys.connection() }),
    ])
  }, [qc])
}
