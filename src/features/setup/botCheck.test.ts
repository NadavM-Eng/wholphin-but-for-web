// The forms' early bot check (flow test G01): solved from the moment the form opens; a quick Send waits instead of failing.
import { describe, expect, it } from 'vitest'
import { SignupError } from '../../api/signup'
import { createBotCheckRunner, type BotProof } from './botCheck'

/** A fake clock and puzzle: `solve` answers "p1", "p2", … after `solveMs` of fake time. */
function setup(opts: { solveMs?: number; failSolves?: number } = {}) {
  let t = 1_000_000
  let solves = 0
  let failures = opts.failSolves ?? 0
  const slept: number[] = []
  const runner = createBotCheckRunner({
    now: () => t,
    sleep: async (ms) => {
      slept.push(ms)
      t += ms
    },
    solve: async () => {
      solves++
      t += opts.solveMs ?? 0
      if (failures > 0) {
        failures--
        throw new Error('offline')
      }
      return `p${solves}`
    },
    minFillMs: 3000,
    freshMs: 8 * 60_000,
  })
  return {
    runner,
    advance: (ms: number) => (t += ms),
    solves: () => solves,
    slept,
  }
}

describe('the early bot check (flow test G01)', () => {
  it('starts solving when the form opens, once even if opened twice', () => {
    const s = setup()
    s.runner.open()
    s.runner.open()
    expect(s.solves()).toBe(1)
  })

  it('a Send one second after opening waits quietly until the minimum fill time, then sends the early solution', async () => {
    const s = setup()
    s.runner.open()
    s.advance(1000)
    const sent: BotProof[] = []
    await s.runner.send(async (p) => sent.push(p))
    expect(sent).toEqual([{ altcha: 'p1', elapsedMs: 3000 }])
    expect(s.slept).toEqual([2000])
    expect(s.solves()).toBe(1)
  })

  it('a Send after a minute goes at once', async () => {
    const s = setup()
    s.runner.open()
    s.advance(60_000)
    const sent: BotProof[] = []
    await s.runner.send(async (p) => sent.push(p))
    expect(sent[0]).toEqual({ altcha: 'p1', elapsedMs: 60_000 })
    expect(s.slept).toEqual([])
  })

  it('a proof the server refuses (spent or expired) is replaced once, quietly', async () => {
    const s = setup()
    s.runner.open()
    s.advance(10_000)
    const seen: string[] = []
    await s.runner.send(async (p) => {
      seen.push(p.altcha)
      if (seen.length === 1) throw new SignupError('bot_check_failed', 'Bot check failed')
      return 'ok'
    })
    expect(seen).toEqual(['p1', 'p2'])
  })

  it('a second refusal reaches the form', async () => {
    const s = setup()
    s.runner.open()
    s.advance(10_000)
    await expect(
      s.runner.send(async () => {
        throw new SignupError('bot_check_failed', 'Bot check failed')
      }),
    ).rejects.toMatchObject({ code: 'bot_check_failed' })
  })

  it('a solution older than the challenge lifetime is solved again', async () => {
    const s = setup()
    s.runner.open()
    // the first puzzle is solved soon after opening
    await new Promise((r) => setTimeout(r, 0))
    s.advance(9 * 60_000)
    const sent: BotProof[] = []
    await s.runner.send(async (p) => sent.push(p))
    expect(sent[0].altcha).toBe('p2')
  })

  it('a puzzle that could not be fetched at open is tried again on Send', async () => {
    const s = setup({ failSolves: 1 })
    s.runner.open()
    s.advance(5000)
    const sent: BotProof[] = []
    await s.runner.send(async (p) => sent.push(p))
    expect(sent[0].altcha).toBe('p2')
  })

  it('after another failure (a name taken, say) the next puzzle is ready for the next try', async () => {
    const s = setup()
    s.runner.open()
    s.advance(5000)
    await expect(
      s.runner.send(async () => {
        throw new SignupError('invalid', 'Name taken')
      }),
    ).rejects.toMatchObject({ code: 'invalid' })
    expect(s.solves()).toBe(2)
    const sent: BotProof[] = []
    await s.runner.send(async (p) => sent.push(p))
    expect(sent[0].altcha).toBe('p2')
    expect(s.solves()).toBe(2)
  })
})
