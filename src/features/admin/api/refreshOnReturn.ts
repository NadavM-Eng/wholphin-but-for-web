// When the admin comes back to the tab (or the window), every admin page on screen is read again in place, for the changes Jellyfin sends no socket message about (a policy, a renamed device, a library option).
import { useQueryClient, type Query, type QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { qk } from '../../../api/queryKeys'

/** Back after at least this long away: a quick look at another tab does not refetch. */
export const AWAY_MS = 3_000
/** At most one refresh this often, whatever mix of focus and visibility events arrives. */
export const RETURN_THROTTLE_MS = 10_000

/** Lists that do not change while the server runs (or that the socket alone writes): never read again on return. */
const STEADY = new Set(['live', 'cultures', 'countries', 'ratings', 'providers', 'types', 'sdCountries', 'languages', 'packages', 'repositories', 'pages'])

/** True for an admin query worth reading again on return. */
export function refreshOnReturn(query: Pick<Query, 'queryKey'>): boolean {
  const parts = query.queryKey.slice(3).filter((p): p is string => typeof p === 'string')
  return !parts.some((p) => STEADY.has(p))
}

/** Marks every admin query stale and refetches the ones on screen; they keep their data until the answer is in. */
export function refreshAdminQueries(qc: QueryClient): Promise<void> {
  return qc.invalidateQueries({ queryKey: qk('admin'), predicate: refreshOnReturn }, { cancelRefetch: false })
}

/** What `watchReturn` needs from the browser; tests pass their own. */
export interface ReturnEnv {
  /** Adds a listener on the document or the window; returns its removal. */
  listen: (target: 'document' | 'window', type: 'visibilitychange' | 'blur' | 'focus', f: () => void) => () => void
  hidden: () => boolean
  now: () => number
}

const browserEnv = (): ReturnEnv => ({
  listen: (target, type, f) => {
    const t = target === 'document' ? document : window
    t.addEventListener(type, f)
    return () => t.removeEventListener(type, f)
  },
  hidden: () => document.visibilityState === 'hidden',
  now: () => Date.now(),
})

/** Calls `onReturn` when the page becomes visible or the window gets focus after being away `AWAY_MS`, throttled. */
export function watchReturn(onReturn: () => void, env: ReturnEnv): () => void {
  let awaySince: number | null = env.hidden() ? env.now() : null
  let last = -Infinity
  const away = () => {
    awaySince ??= env.now()
  }
  const back = () => {
    const t = env.now()
    const since = awaySince
    awaySince = null
    if (since == null || t - since < AWAY_MS || t - last < RETURN_THROTTLE_MS) return
    last = t
    onReturn()
  }
  const off = [
    env.listen('document', 'visibilitychange', () => (env.hidden() ? away() : back())),
    env.listen('window', 'blur', away),
    env.listen('window', 'focus', back),
  ]
  return () => off.forEach((f) => f())
}

/** Mounted once in the admin layout. */
export function useAdminRefreshOnReturn(): void {
  const qc = useQueryClient()
  useEffect(() => watchReturn(() => void refreshAdminQueries(qc), browserEnv()), [qc])
}
