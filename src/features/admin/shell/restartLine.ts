// Which state the restart line at the end of every top bar shows (components sheet K-Popups): needed, restarting (with the time since), did not come back after 2 minutes, shutting down, shut down, and "the server is back" for 5 s.

export type RestartLineState =
  | { kind: 'needed' }
  | { kind: 'restarting'; seconds: number }
  | { kind: 'slow' }
  | { kind: 'shuttingDown' }
  | { kind: 'down' }
  | { kind: 'back' }
  | null

/** After this long without the server, the line says so and offers to look again. */
export const RESTART_SLOW_MS = 120_000
/** "The server is back" stays this long. */
export const RESTART_BACK_MS = 5_000

export interface RestartLineInput {
  serverState: 'running' | 'restarting' | 'shuttingDown'
  serverStateAt: number
  serverDownAt: number | null
  backAt: number | null
}

export function restartLine(p: RestartLineInput, needed: boolean, now: number): RestartLineState {
  if (p.serverState === 'restarting') {
    const ms = Math.max(0, now - p.serverStateAt)
    return ms >= RESTART_SLOW_MS ? { kind: 'slow' } : { kind: 'restarting', seconds: Math.floor(ms / 1000) }
  }
  if (p.serverState === 'shuttingDown') return p.serverDownAt != null ? { kind: 'down' } : { kind: 'shuttingDown' }
  // a clock read before the server came back still counts as "just back"
  if (p.backAt != null && now - p.backAt < RESTART_BACK_MS) return { kind: 'back' }
  return needed ? { kind: 'needed' } : null
}

/** m:ss */
export function elapsed(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
