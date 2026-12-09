// The sign-up and reset forms' bot check, started when the form opens: a quick (autofilled) Send waits quietly for the puzzle and the minimum fill time instead of failing (flow test G01).
import { useEffect, useState } from 'react'
import { isSignupError, MIN_FILL_MS, signupApi, solveBotCheck } from '../../api/signup'

/** What a send carries for the bot check. */
export type BotProof = { altcha: string; elapsedMs: number }

export type BotCheckRunnerDeps = {
  /** Fetches a challenge and solves it: the `altcha` field. */
  solve: () => Promise<string>
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  /** The server refuses a form sent sooner than this after it opened. */
  minFillMs?: number
  /** A solution older than this is solved again (the server's challenges last 10 minutes). */
  freshMs?: number
}

export type BotCheckRunner = {
  /** The form opened: start the clock and the first puzzle. */
  open(): void
  /**
   * Runs `send` with a proof, waiting for the puzzle and the minimum fill time as needed. When the server refuses
   * the proof (`bot_check_failed`: spent, expired), tries once more with a new one. After any other failure the next
   * puzzle is solved in the background, ready for the next try.
   */
  send<T>(send: (proof: BotProof) => Promise<T>): Promise<T>
}

export function createBotCheckRunner({
  solve,
  now = Date.now,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  minFillMs = MIN_FILL_MS,
  freshMs = 8 * 60_000,
}: BotCheckRunnerDeps): BotCheckRunner {
  let openedAt: number | null = null
  let next: Promise<{ altcha: string; at: number } | null> | null = null

  // a failed attempt (network) resolves to null: Send tries again
  const start = () => (next = solve().then((altcha) => ({ altcha, at: now() }), () => null))

  const proof = async (): Promise<BotProof> => {
    let solved = await (next ?? start())
    if (!solved || now() - solved.at > freshMs) solved = await start()
    // the server takes each solution once
    next = null
    if (!solved) throw new Error('The check that you are a person could not start')
    const opened = openedAt ?? now()
    const wait = opened + minFillMs - now()
    if (wait > 0) await sleep(wait)
    return { altcha: solved.altcha, elapsedMs: now() - opened }
  }

  return {
    open() {
      // React's development double effect opens it twice: one clock, one puzzle
      if (openedAt != null) return
      openedAt = now()
      start()
    },
    async send(send) {
      try {
        return await send(await proof())
      } catch (e) {
        if (!isSignupError(e, 'bot_check_failed')) {
          start()
          throw e
        }
      }
      return send(await proof())
    },
  }
}

/** The runner for a form's lifetime, solving against the sign-up API (server or development mock). */
export function useBotCheck(): BotCheckRunner {
  const [runner] = useState(() => createBotCheckRunner({ solve: () => signupApi.challenge().then((c) => solveBotCheck(c)) }))
  useEffect(() => runner.open(), [runner])
  return runner
}
