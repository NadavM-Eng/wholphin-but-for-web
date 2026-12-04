// Tests of the server power state machine: a restart or shutdown clears only on a real signal, never on a cached or too-early answer.
import { describe, expect, it } from 'vitest'
import { DOWN_POLL_MS, RUNNING, pollInterval, reducePower, type PowerEvent, type PowerState } from './liveStore'

const run = (events: PowerEvent[], from: PowerState = RUNNING) => events.reduce(reducePower, from)

describe('reducePower', () => {
  it('stamps the state with the time of the message', () => {
    expect(run([{ type: 'set', state: 'restarting', at: 1000 }])).toEqual({ serverState: 'restarting', serverStateAt: 1000, serverDownAt: null })
  })

  it('a socket restart message followed by an old (cached) answer does not clear', () => {
    const s = run([
      { type: 'set', state: 'restarting', at: 10_000 },
      { type: 'infoOk', at: 9_000 }, // the answer is older than the state
    ])
    expect(s.serverState).toBe('restarting')
  })

  it('an answer from the still-exiting process 10 s later does not clear', () => {
    const s = run([
      { type: 'set', state: 'restarting', at: 10_000 },
      { type: 'infoOk', at: 20_000 }, // newer, but the server was never seen down
    ])
    expect(s.serverState).toBe('restarting')
  })

  it('a failed request and then a successful one clear it', () => {
    const s = run([
      { type: 'set', state: 'restarting', at: 10_000 },
      { type: 'infoFailed', at: 15_000 },
      { type: 'infoOk', at: 25_000 },
    ])
    expect(s).toEqual(RUNNING)
  })

  it('a success that is not later than the failure does not clear', () => {
    const s = run([
      { type: 'set', state: 'shuttingDown', at: 10_000 },
      { type: 'infoFailed', at: 15_000 },
      { type: 'infoOk', at: 14_000 },
    ])
    expect(s.serverState).toBe('shuttingDown')
  })

  it('a failure from before the state was set is ignored', () => {
    const s = run([
      { type: 'set', state: 'restarting', at: 10_000 },
      { type: 'infoFailed', at: 9_000 },
      { type: 'infoOk', at: 12_000 },
    ])
    expect(s.serverState).toBe('restarting')
  })

  it('the socket reopening clears both states', () => {
    expect(run([{ type: 'set', state: 'restarting', at: 1 }, { type: 'socketUp' }])).toEqual(RUNNING)
    expect(run([{ type: 'set', state: 'shuttingDown', at: 1 }, { type: 'socketUp' }])).toEqual(RUNNING)
  })

  it('shutting down clears by the same rule when the server is brought back by hand', () => {
    const s = run([
      { type: 'set', state: 'shuttingDown', at: 1_000 },
      { type: 'infoFailed', at: 6_000 },
      { type: 'infoFailed', at: 11_000 },
      { type: 'infoOk', at: 300_000 },
    ])
    expect(s).toEqual(RUNNING)
  })

  it('does nothing while the server is running', () => {
    expect(run([{ type: 'infoFailed', at: 5 }, { type: 'infoOk', at: 6 }])).toEqual(RUNNING)
  })
})

describe('polling while the server is down', () => {
  it('the poll hook never asks faster than every few seconds (the floor is applied on top of pollInterval)', () => {
    expect(DOWN_POLL_MS).toBeGreaterThanOrEqual(5000)
    expect(Math.max(pollInterval(false, 2000), DOWN_POLL_MS)).toBe(DOWN_POLL_MS)
  })
})
