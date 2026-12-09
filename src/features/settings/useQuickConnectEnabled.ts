// Whether the signed-in person's server has Quick Connect switched on: the drawer shows its Quick Connect item only then.
import { useQuery } from '@tanstack/react-query'
import { BUSY_SERVER_TIMEOUT_MS, getQuickConnectEnabled, useSession } from '../../api/session'

/** Shares the sign-in page's cache entry (the answer is the server's, the same for every user). */
export function useQuickConnectEnabled(): boolean {
  const server = useSession()?.server ?? null
  const query = useQuery({
    queryKey: ['setup', server?.id ?? null, 'quickConnectEnabled'],
    queryFn: () => getQuickConnectEnabled(server!, BUSY_SERVER_TIMEOUT_MS),
    enabled: !!server,
    staleTime: 5 * 60_000,
  })
  return query.data === true
}
