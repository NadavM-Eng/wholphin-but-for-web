// Asking for access to Request content in server mode: the person's own ask (read again every minute while it waits, and when the page comes back into view), sending it, and withdrawing it.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { qk } from '../../api/queryKeys'
import { seerrAccessApi, type MyAccess } from '../../api/seerrAccess'

const mineKey = () => qk('seerrAccess', 'mine')

/** The person's own ask; `enabled` only where they cannot request (server mode, no account or no permission). */
export function useMyAccess(enabled: boolean) {
  return useQuery({
    queryKey: mineKey(),
    queryFn: () => seerrAccessApi.viewer.mine(),
    enabled,
    // a waiting ask is checked every minute while the page is open, so approval opens the page by itself
    refetchInterval: (q) => (q.state.data?.state === 'waiting' ? 60_000 : false),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  })
}

/** Sends the ask (with the optional note) or withdraws it; the answer replaces the cached ask. */
export function useAccessActions() {
  const qc = useQueryClient()
  const put = (m: MyAccess) => qc.setQueryData(mineKey(), m)
  const ask = useMutation({ mutationFn: (note: string) => seerrAccessApi.viewer.ask(note.trim() || undefined), onSuccess: put })
  const cancel = useMutation({ mutationFn: () => seerrAccessApi.viewer.cancel(), onSuccess: put })
  return { ask, cancel }
}
