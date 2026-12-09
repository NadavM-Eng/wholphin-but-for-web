// The admin panel's share of the app's one live Jellyfin connection (src/api/live): asks for the admin message types while an admin page is open, feeds every message to the reducer, and follows the connection's up/down state.
import type { Api } from '@jellyfin/sdk'
import type { QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { acquireLiveTopics, isLiveUp, subscribeLive, type LiveListener } from '../../../api/live/connection'
import { useSession } from '../../../api/session'
import { adminKeys, liveTargets } from './keys'
import { applyLiveMessage, queryClientSink, type LiveMessage, type LiveSink } from './liveReducer'
import { dispatchPower, resetAdminLive, setAdminLive } from './liveStore'

/**
 * The message types the admin panel listens to. The first three have a Start/Stop pair, sent by the shared connection
 * while an admin page holds them (Jellyfin refuses them for a non-admin); the others come without asking.
 */
export const ADMIN_SOCKET_TYPES = [
  'Sessions',
  'ScheduledTasksInfo',
  'ActivityLogEntry',
  'ScheduledTaskEnded',
  'RefreshProgress',
  'RestartRequired',
  'ServerRestarting',
  'ServerShuttingDown',
  'PackageInstalling',
  'PackageInstallationCompleted',
  'PackageInstallationFailed',
  'PackageInstallationCancelled',
  'PackageUninstalled',
  'LibraryChanged',
  'UserUpdated',
  'UserDeleted',
  'TimerCreated',
  'TimerCancelled',
  'SeriesTimerCreated',
  'SeriesTimerCancelled',
] as const

/** The types the admin panel asks the server to start (the ones with a Start/Stop pair). */
export const ADMIN_TOPICS = ['Sessions', 'ScheduledTasksInfo', 'ActivityLogEntry'] as const

/** Let go of the admin types this long after the last admin page left, so moving between pages does not stop and restart them. */
export const SOCKET_GRACE_MS = 1500

/** What the admin side needs from the shared connection; tests pass their own. */
export interface AdminLiveEnv {
  subscribe: (listener: LiveListener) => () => void
  acquireTopics: (types: readonly string[]) => () => void
  isUp: () => boolean
}

const sharedEnv: AdminLiveEnv = { subscribe: subscribeLive, acquireTopics: acquireLiveTopics, isUp: isLiveUp }

/** Joins the shared connection for the admin panel; returns the function that leaves it. */
function connect(qc: QueryClient, sink: LiveSink, env: AdminLiveEnv): () => void {
  let wasUp = false
  const refetchAll = () => {
    // The server pushes only on change, so after a (re)connect everything is read again over HTTP. After a gap
    // (not the first connect, when the pages are loading anyway) that includes what the missed messages would have refreshed.
    const gap = wasUp ? [...liveTargets.people(), ...liveTargets.libraries()] : []
    wasUp = true
    for (const k of [adminKeys.sessions(), adminKeys.tasks(), adminKeys.activityArea(), adminKeys.systemInfo(), ...gap]) {
      void qc.invalidateQueries({ queryKey: k })
    }
  }
  // after the admin panel left, nothing more reaches its store
  let active = true
  const onStatus = (up: boolean) => {
    if (!active) return
    // A socket that comes (back) up starts from a clean state: the refetch below is the truth about a pending restart.
    setAdminLive(up ? { socketUp: true, restartRequired: false } : { socketUp: false })
    if (up) dispatchPower({ type: 'socketUp' })
    if (up) refetchAll()
  }

  setAdminLive({ socketUp: false })
  const unsubscribe = env.subscribe({
    message: (message) => {
      if (active) applyLiveMessage(message as LiveMessage, sink)
    },
    status: onStatus,
  })
  const releaseTopics = env.acquireTopics(ADMIN_TOPICS)
  // the connection may already be up (the viewer side opened it): the admin store starts from that
  if (env.isUp()) onStatus(true)

  return () => {
    active = false
    unsubscribe()
    releaseTopics()
    resetAdminLive()
  }
}

interface Entry {
  count: number
  release: (() => void) | null
  graceTimer: ReturnType<typeof setTimeout> | null
}
const entries = new WeakMap<Api, Entry>()

/**
 * Joins the live connection for the admin panel of `api` (or the join already made) and returns the function that
 * leaves it. The admin types are let go `graceMs` after the last admin page left. Opening, closing, the one-socket rule
 * across tabs and pagehide belong to the shared connection.
 */
export function acquireAdminSocket(
  api: Api,
  qc: QueryClient,
  sink: LiveSink = queryClientSink(qc, setAdminLive, (state, at) => dispatchPower({ type: 'set', state, at })),
  graceMs: number = SOCKET_GRACE_MS,
  env: AdminLiveEnv = sharedEnv,
): () => void {
  let entry = entries.get(api)
  if (!entry) {
    entry = { count: 0, release: null, graceTimer: null }
    entries.set(api, entry)
  }
  const e = entry
  if (e.graceTimer) {
    clearTimeout(e.graceTimer)
    e.graceTimer = null
  }
  e.count += 1
  if (!e.release) e.release = connect(qc, sink, env)
  let done = false
  return () => {
    if (done) return
    done = true
    e.count -= 1
    if (e.count > 0) return
    e.graceTimer = setTimeout(() => {
      e.graceTimer = null
      if (e.count === 0) {
        e.release?.()
        e.release = null
      }
    }, graceMs)
  }
}

/**
 * Keeps the admin share of the live connection while the calling component is mounted (mount it once, in the admin
 * layout). Sign-out and user change change the session, which leaves it.
 */
export function useAdminLive(): void {
  const session = useSession()
  const qc = useQueryClient()
  const api = session?.api
  useEffect(() => {
    if (!api) return
    return acquireAdminSocket(api, qc)
  }, [api, qc])
}
