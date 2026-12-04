// Route guard of the admin area: refetches /Users/Me on entry, sends non-administrators Home and keeps the session's policy current.
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'
import { qk } from '../../../api/queryKeys'
import { useSession } from '../../../api/session'
import { nav } from '../../../app/nav'
import { useAdminTexts } from '../../../i18n/useAdminTexts'
import { useSessionStore } from '../../../stores/session'
import { LoadingPage } from '../../../ui'
import { AdminLayout } from './AdminLayout'
import { gateDecision, isAdministrator } from './gate'

export function RequireAdmin() {
  const { t } = useTranslation()
  const session = useSession()
  const textsReady = useAdminTexts()
  const api = session?.api
  // staleTime 0 and no cache kept: every entry into the admin area asks the server again.
  const me = useQuery({
    queryKey: qk('admin', 'me'),
    enabled: !!api,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) => (await getUserApi(api!).getCurrentUser({ signal })).data,
  })

  // The session keeps the policy the drawer reads; update it with the fresh answer (promotion or demotion).
  const fresh = me.data
  useEffect(() => {
    if (!fresh) return
    useSessionStore.setState((s) => (s.current && s.current.user.id === session?.user.id ? { current: { ...s.current, userDto: fresh } } : {}))
  }, [fresh, session?.user.id])

  const decision = gateDecision({ cached: isAdministrator(session?.userDto), fresh, failed: me.isError })
  if (decision === 'denied') return <Navigate to={nav.home()} replace />
  if (decision === 'checking' || !textsReady) return <LoadingPage label={t('web_admin_shell_checking')} />
  return <AdminLayout />
}
