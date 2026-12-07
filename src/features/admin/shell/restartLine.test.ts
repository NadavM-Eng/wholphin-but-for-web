import { describe, expect, it } from 'vitest'
import { elapsed, restartLine, RESTART_BACK_MS, RESTART_SLOW_MS } from './restartLine'

const base = { serverState: 'running' as const, serverStateAt: 0, serverDownAt: null, backAt: null }

describe('restartLine', () => {
  it('nothing, or "needed" when a restart is waiting', () => {
    expect(restartLine(base, false, 1000)).toBeNull()
    expect(restartLine(base, true, 1000)).toEqual({ kind: 'needed' })
  })
  it('restarting counts the seconds, then says it is slow after 2 minutes', () => {
    const p = { ...base, serverState: 'restarting' as const, serverStateAt: 10_000 }
    expect(restartLine(p, true, 22_500)).toEqual({ kind: 'restarting', seconds: 12 })
    expect(restartLine(p, true, 10_000 + RESTART_SLOW_MS)).toEqual({ kind: 'slow' })
  })
  it('shutting down, then shut down once the server was seen gone', () => {
    const p = { ...base, serverState: 'shuttingDown' as const, serverStateAt: 10 }
    expect(restartLine(p, false, 100)).toEqual({ kind: 'shuttingDown' })
    expect(restartLine({ ...p, serverDownAt: 50 }, false, 100)).toEqual({ kind: 'down' })
  })
  it('"back" for 5 s after the restart, even while the old "needed" answer is still cached', () => {
    const p = { ...base, backAt: 1000 }
    expect(restartLine(p, true, 1000 + RESTART_BACK_MS - 1)).toEqual({ kind: 'back' })
    expect(restartLine(p, true, 1000 + RESTART_BACK_MS)).toEqual({ kind: 'needed' })
    expect(restartLine(p, false, 1000 + RESTART_BACK_MS)).toBeNull()
  })
  it('elapsed is m:ss', () => {
    expect(elapsed(12)).toBe('0:12')
    expect(elapsed(75)).toBe('1:15')
  })
})
