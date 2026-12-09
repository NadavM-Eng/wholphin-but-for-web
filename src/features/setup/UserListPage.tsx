import { useLocation, useSearchParams } from 'react-router'
import { SwitchUserScreen } from './SwitchUserScreen'

/**
 * /setup/users and /setup/login?username&mode=password&next: "Who's watching?" for the selected (or preset) server
 * (upstream SetupDestination.UserList). /setup/login with mode=password opens the password panel under the named
 * person (or under "Another account"); without mode it opens the Quick Connect dialog. Both routes resolve to this
 * one component (LoginPage re-exports it), so opening and closing the panel keeps the page mounted: no refetch, and
 * focus returns to the circle that opened it.
 */
export default function SwitchUserPage() {
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const login = /\/login\/?$/.test(pathname)
    ? { username: params.get('username') ?? '', password: params.get('mode') === 'password', pin: params.get('mode') === 'pin' }
    : null
  return <SwitchUserScreen login={login} />
}
