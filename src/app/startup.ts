import { initSession } from '../api/session'
import { setItemMenuHandlers } from '../features/common/itemMenuHandlers'
import { installClientLog } from '../features/settings/clientLog'
import { captureQuickConnectTap } from '../features/settings/quickConnectLink'
import { initI18n } from '../i18n'
import { deleteChosenStreams } from '../stores/playbackChoices'
import { bindPrefsToSession, getPref } from '../stores/preferences'
import { bindPrefsSync } from '../stores/prefsSync'
import { initScale } from '../theme/scale'
import { bindPreferenceEffects } from './applyPreferences'
import { installModalityTracking } from './shell/shellFocus'
import { initSpatialNav } from './spatialNav'
import { installStartupPrefetch } from './startupPrefetch'
import { queryClient } from '../api/queryClient'
import { installSnapshotSaving } from '../api/sessionSnapshot'
import { installRefreshOnReturn } from '../api/refreshOnReturn'
import { installLiveConnection } from '../api/live/connection'
import { installLiveUpdates } from '../features/common/liveUpdates'

/**
 * App start (MainActivityViewModel.appStart): scale, preferences side effects, i18n, keyboard navigation,
 * then the session restore runs in the background while RootLayout shows a spinner.
 */
export async function startApp(): Promise<void> {
  // index.html's feature test found a browser below the supported baseline and shows its notice instead.
  if (document.documentElement.hasAttribute('data-unsupported')) return new Promise<void>(() => {})
  // a one-tap Quick Connect link's number and code leave the address before anything can log it (security review 8, T3)
  captureQuickConnectTap()
  initScale()
  bindPrefsToSession()
  // the person's settings follow them: their Jellyfin documents and the administrator's defaults (prefsSync.ts)
  bindPrefsSync()
  // the Debug page's log and "Send app logs" see the whole session, not only what came after opening them
  installClientLog()
  bindPreferenceEffects()
  initSpatialNav()
  // "Clear track choices" forgets the saved audio/subtitle picks (ItemPlaybackRepository.deleteChosenStreams);
  // a detail page that shows the choices may install its own handler that also refreshes its view.
  // "Send media info log to server" (ServerReportService.sendMediaReportFor).
  setItemMenuHandlers({
    clearTrackChoices: (item) => deleteChosenStreams(item),
    sendMediaInfoLog: (item) => void import('../features/detail/common/mediaReport').then((m) => m.sendMediaReport(item)),
  })
  // input modality (highlight owner, last input, overlay openers) for every route, not only the shell
  installModalityTracking()
  installStartupPrefetch()
  installSnapshotSaving(queryClient)
  // back on the tab or window: stale data on screen is read again in place
  installRefreshOnReturn()
  // Jellyfin's live messages (watched marks, library changes, the user's account) update the pages in place
  installLiveUpdates(queryClient)
  installLiveConnection()
  // The session check goes out first: a UI language other than English loads its strings meanwhile (one more
  // round trip before the first screen otherwise). The app still renders only after both.
  const session = initSession({ signInAutomatically: getPref('signInAuto') })
  await initI18n(getPref('userInterfaceLanguage'))
  void session
}
