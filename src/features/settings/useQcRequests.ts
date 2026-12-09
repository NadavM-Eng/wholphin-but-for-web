// Asks our server every 5 s, while this tab is visible, whether a new device waits to sign in as this person ("Someone wants to sign in as you"); slower after errors, never for administrators.
import { useQuery } from '@tanstack/react-query'
import { fetchQcPending, qcPopupAvailable } from '../../api/qcPopup/client'
import type { QcPendingAnswer } from '../../api/qcPopup/types'
import { qk } from '../../api/queryKeys'
import { getSession, useSession } from '../../api/session'

export const QC_PENDING = 'qc-pending'

/** 5 s, doubling after each failed ask up to a minute. */
export const qcPollDelay = (fails: number) => Math.min(60_000, 5_000 * 2 ** Math.min(fails, 4))

// one poller per tab (the host in the signed-in layout); the count of asks that failed in a row
let fails = 0

/**
 * Polling, not a stream: an EventSource cannot send the Authorization header, and a token in the address would end up
 * in logs (plan section 2). Hidden tabs do not ask (TanStack pauses the interval) and ask at once on becoming visible.
 * Administrators are never asked about (security review 4, Q2; the server refuses them too).
 */
export function useQcRequests() {
  const session = useSession()
  const admin = session?.userDto.Policy?.IsAdministrator === true
  return useQuery<QcPendingAnswer>({
    queryKey: qk(QC_PENDING),
    queryFn: async ({ signal }) => {
      const s = getSession()
      if (!s) throw new Error('Not signed in')
      try {
        const answer = await fetchQcPending(s.api.authorizationHeader, signal)
        fails = 0
        return answer
      } catch (e) {
        fails += 1
        throw e
      }
    },
    enabled: !!session && !admin && qcPopupAvailable(),
    refetchInterval: (q) => (q.state.data?.off ? false : qcPollDelay(fails)),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    retry: false,
    staleTime: 0,
  })
}

/** For the Quick Connect page: until when this person's pop-ups are paused (Q10), from the poller's last answer. */
export function useQcPausedUntil(): number | null {
  const q = useQuery<QcPendingAnswer>({ queryKey: qk(QC_PENDING), enabled: false })
  // the server sends it only while the pause lasts
  return q.data?.pausedUntil ?? null
}
