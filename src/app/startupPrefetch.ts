// Start-up's early requests (experiment, perf/exotic): the first data Home and the drawer need, sent while start-up still confirms the stored user, under the query keys the session will use.
import { queryClient } from '../api/queryClient'
import { onSessionCandidate } from '../api/session'
import { wholphinDisplayPrefsQuery, DEFAULT_DISPLAY_PREFS_ID, DISPLAY_PREFS_CLIENT } from '../features/common/displayPreferences'
import { userViewsQuery } from '../features/common/libraries'

/**
 * Without this, these go out only after `GET /Users/Me` answered and the page has drawn: one more round trip before
 * Home's rows can be asked for. A failed or unused early answer costs nothing: the pages ask again as before.
 */
export function installStartupPrefetch() {
  onSessionCandidate(({ serverId, userId, api }) => {
    const key = (...parts: unknown[]) => [serverId, userId, ...parts]
    void queryClient.prefetchQuery(userViewsQuery(api, userId, key('userViews')))
    void queryClient.prefetchQuery(wholphinDisplayPrefsQuery(api, userId, key('displayPreferences', DEFAULT_DISPLAY_PREFS_ID, DISPLAY_PREFS_CLIENT)))
    // the plugin probe lives with Home's settings (a module of its own chunk): loaded now, in parallel
    void import('../features/home/model/homeSettings').then((m) => queryClient.prefetchQuery(m.serverPluginQuery(api, key('home', 'serverPlugin'))))
  })
}
