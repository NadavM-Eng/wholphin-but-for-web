// Ref-counted admin live connection: rides the SDK's own WebSocket service (ApiKey token, keep-alive, backoff reconnect) and feeds the reducer.
import type { Api } from '@jellyfin/sdk'
import type { QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSession } from '../../../api/session'
import { adminKeys } from './keys'
import { applyLiveMessage, queryClientSink, type LiveMessage, type LiveSink } from './liveReducer'
import { dispatchPower, resetAdminLive, setAdminLive } from './liveStore'

/**
 * The message types the admin panel listens to. The first three have a Start/Stop pair that the SDK sends itself
 * (default interval 0,1000); the others need no subscription message.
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
] as const

/** The part of the SDK's private socket service this file reads (its status). */
interface SocketServiceLike {
  socketStatus: number | 'disconnected'
  onStatusChange: (listener: (status: number | 'disconnected') => void) => () => void
}

/** Drop the socket this long after the last admin page left, so moving between pages does not reconnect. */
export const SOCKET_GRACE_MS = 1500
const OPEN = 1

interface Entry {
  count: number
  release: (() => void) | null
  graceTimer: ReturnType<typeof setTimeout> | null
}
const entries = new WeakMap<Api, Entry>()

function connect(api: Api, qc: QueryClient, sink: LiveSink): () => void {
  const unsubscribe = api.subscribe([...ADMIN_SOCKET_TYPES], (message) => applyLiveMessage(message as LiveMessage, sink))
  const service = (api as unknown as { webSocket?: SocketServiceLike }).webSocket
  const refetchAll = () => {
    // The server pushes only on change, so after a (re)connect everything is read again over HTTP.
    for (const key of [adminKeys.sessions(), adminKeys.tasks(), adminKeys.activityArea(), adminKeys.systemInfo()]) {
      void qc.invalidateQueries({ queryKey: key })
    }
  }
  const onStatus = (status: number | 'disconnected') => {
    const up = status === OPEN
    // A socket that comes (back) up starts from a clean state: the refetch below is the truth about a pending restart.
    setAdminLive(up ? { socketUp: true, restartRequired: false } : { socketUp: false })
    if (up) dispatchPower({ type: 'socketUp' })
    if (up) refetchAll()
  }
  setAdminLive({ socketUp: service?.socketStatus === OPEN })
  const offStatus = service?.onStatusChange(onStatus)
  return () => {
    offStatus?.()
    unsubscribe()
    resetAdminLive()
  }
}

/**
 * Opens the live connection for `api` (or joins the open one) and returns the function that leaves it.
 * The connection closes `graceMs` after the last one left.
 */
export function acquireAdminSocket(
  api: Api,
  qc: QueryClient,
  sink: LiveSink = queryClientSink(qc, setAdminLive, (state, at) => dispatchPower({ type: 'set', state, at })),
  graceMs: number = SOCKET_GRACE_MS,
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
  if (!e.release) e.release = connect(api, qc, sink)
  let left = false
  return () => {
    if (left) return
    left = true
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
 * Keeps the live connection open while the calling component is mounted (mount it once, in the admin layout).
 * Sign-out and user change unmount or change the session, which leaves the connection; a 401 on any HTTP call signs
 * the user out through the app's global handler, which does the same.
 */
export function useAdminLive(): void {
  const session = useSession()
  const qc = useQueryClient()
  const api = session?.api
  useEffect(() => {
    if (!api) return
    const leave = acquireAdminSocket(api, qc)
    return leave
  }, [api, qc])
}
