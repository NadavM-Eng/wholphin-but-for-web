// The one place the sign-in page gets its list of people from: the server's public users and server version, merged with the users saved in this browser.
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { BUSY_SERVER_TIMEOUT_MS, getPublicSystemInfo, getPublicUsers, type SavedServer } from '../../api/session'
import { useSessionStore } from '../../stores/session'
import { mergeSignInPeople, type SignInPerson } from './signInPeople'

export type SignInPeople = {
  people: SignInPerson[]
  /**
   * `GET /Users/Public` and `GET /System/Info/Public`, side by side and waiting for a busy server: either failing puts the
   * page in its error state.
   */
  query: ReturnType<typeof useSignInPeopleQuery>
}

function useSignInPeopleQuery(server: SavedServer | null) {
  return useQuery({
    queryKey: ['setup', server?.id ?? null, 'users'],
    queryFn: async () => {
      const [publicUsers, info] = await Promise.all([getPublicUsers(server!), getPublicSystemInfo(server!.url, BUSY_SERVER_TIMEOUT_MS)])
      return { publicUsers, version: info.Version ?? null }
    },
    enabled: !!server,
    retry: false,
    staleTime: 0,
  })
}

/**
 * Who the sign-in page shows for `server`. Any future rule about who may be seen there (people who hid themselves,
 * only people saved on this device, a household passcode) filters or replaces this list here, not in the page.
 */
export function useSignInPeople(server: SavedServer | null): SignInPeople {
  const allUsers = useSessionStore((s) => s.users)
  const query = useSignInPeopleQuery(server)
  const people = useMemo(() => {
    if (!server) return []
    const saved = Object.values(allUsers).filter((u) => u.serverId === server.id)
    return mergeSignInPeople(saved, query.data?.publicUsers ?? [])
  }, [server, allUsers, query.data])
  return { people, query }
}
