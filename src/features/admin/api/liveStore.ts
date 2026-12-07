// Small store of what the admin socket knows that is not query data: whether it is up, a pending RestartRequired message and the server's power state.
import { create } from 'zustand'

export type ServerPowerState = 'running' | 'restarting' | 'shuttingDown'

interface AdminLiveState {
  /** True while the socket is open. When false, the live queries poll instead. */
  socketUp: boolean
  /** A `RestartRequired` message arrived (cleared only by a page reload after the restart). */
  restartRequired: boolean
  serverState: ServerPowerState
  /** When `serverState` last left 'running' (ms); an answer older than this says nothing about the restart. */
  serverStateAt: number
  /** When a system-info request failed after `serverStateAt` (the server was seen down); null until then. */
  serverDownAt: number | null
  /** When the server came back from a restart (the restart line says so for a few seconds). */
  backAt: number | null
}

export const useAdminLiveStore = create<AdminLiveState>()(() => ({
  socketUp: false,
  restartRequired: false,
  serverState: 'running',
  serverStateAt: 0,
  serverDownAt: null,
  backAt: null,
}))

export function setAdminLive(patch: Partial<AdminLiveState>): void {
  useAdminLiveStore.setState(patch)
}

/** Back to the initial state: the flags belong to one server session, so a new one (or a sign-out) starts clean. */
export function resetAdminLive(): void {
  useAdminLiveStore.setState({ socketUp: false, restartRequired: false, serverState: 'running', serverStateAt: 0, serverDownAt: null, backAt: null })
}

/** What the power state of the server is made of; the machine below moves it. */
export interface PowerState {
  serverState: ServerPowerState
  serverStateAt: number
  serverDownAt: number | null
}

export type PowerEvent =
  /** The server was told to restart or shut down (by this tab or by a socket message), at `at`. */
  | { type: 'set'; state: 'restarting' | 'shuttingDown'; at: number }
  /** The socket opened (again). */
  | { type: 'socketUp' }
  /** A system-info request failed at `at`. */
  | { type: 'infoFailed'; at: number }
  /** A system-info request succeeded; the answer was received at `at`. */
  | { type: 'infoOk'; at: number }

export const RUNNING: PowerState = { serverState: 'running', serverStateAt: 0, serverDownAt: null }

/**
 * The state machine of "the server is restarting / shutting down". The server counts as back only on a real signal:
 * the socket reopened, or a system-info request FAILED after the state was set and a later one succeeded. An answer
 * that is older than the state (cache) or that comes from the process still exiting (no failure seen yet) clears nothing.
 * (`/System/Info` carries nothing that tells one process from the next, so there is no third signal.)
 */
export function reducePower(p: PowerState, e: PowerEvent): PowerState {
  switch (e.type) {
    case 'set':
      return { serverState: e.state, serverStateAt: e.at, serverDownAt: null }
    case 'socketUp':
      return RUNNING
    case 'infoFailed':
      if (p.serverState === 'running' || e.at < p.serverStateAt) return p
      return { ...p, serverDownAt: Math.max(p.serverDownAt ?? 0, e.at) }
    case 'infoOk':
      if (p.serverState === 'running' || p.serverDownAt == null || e.at <= p.serverDownAt || e.at <= p.serverStateAt) return p
      return RUNNING
  }
}

/** Feeds one event to the store. */
export function dispatchPower(e: PowerEvent): void {
  const s = useAdminLiveStore.getState()
  const next = reducePower({ serverState: s.serverState, serverStateAt: s.serverStateAt, serverDownAt: s.serverDownAt }, e)
  if (next.serverState !== s.serverState || next.serverStateAt !== s.serverStateAt || next.serverDownAt !== s.serverDownAt) {
    const back = s.serverState === 'restarting' && next.serverState === 'running'
    useAdminLiveStore.setState(back ? { ...next, backAt: Date.now() } : next)
  }
}

/** Sessions the server lists as active (its own default window, 16 minutes); a socket push is cut to the same window. */
export const ACTIVE_WITHIN_SECONDS = 960

/** Poll intervals of the fallback (plan 3.5), used while the socket is down. */
export const POLL_MS = { sessions: 2_000, tasks: 10_000, activity: 30_000, systemInfo: 30_000 } as const

/** While the socket is up the queries still refetch this slowly, in case it is half dead (open but silent). */
export const SLOW_POLL_MS = 30_000

/**
 * `refetchInterval` for a live query: `SLOW_POLL_MS` while the socket is up, else `ms`.
 * React Query itself pauses an interval while the tab is hidden (`refetchIntervalInBackground` is false by default).
 */
export function pollInterval(socketUp: boolean, ms: number): number {
  return socketUp ? SLOW_POLL_MS : ms
}

/** While the server is restarting or shut down, no query asks more often than this. */
export const DOWN_POLL_MS = 5_000

/** Hook form of `pollInterval`; at most one request per query every `DOWN_POLL_MS` while the server is down. */
export function useLivePoll(ms: number): number {
  const socketUp = useAdminLiveStore((s) => s.socketUp)
  const down = useAdminLiveStore((s) => s.serverState !== 'running')
  const interval = pollInterval(socketUp, ms)
  return down ? Math.max(interval, DOWN_POLL_MS) : interval
}
