// The sign-up forms' bot check: ALTCHA proof-of-work challenges (altcha-lib, MIT), signed with keys from SIGNUP_SECRET, each solution accepted once.
import { createChallenge, randomInt, verifySolution, type Challenge, type Solution } from 'altcha-lib'
import { deriveKey } from 'altcha-lib/algorithms/sha'

export interface BotCheckOptions {
  secret: string
  keySecret: string
  /** The answer is somewhere in [counterMin, counterMax]: about a second on a phone at the defaults (plan 7.2). */
  counterMin?: number
  counterMax?: number
  ttlMs?: number
}

export interface BotCheck {
  challenge(): Promise<Challenge>
  /** True for a fresh, correct solution of a challenge this server signed; a second use of the same one is false. */
  verify(payload: string): Promise<boolean>
}

const PAYLOAD_MAX = 4096

function decode(payload: string): { challenge: Challenge; solution: Solution } | null {
  if (typeof payload !== 'string' || !payload || payload.length > PAYLOAD_MAX) return null
  try {
    const v = JSON.parse(Buffer.from(payload, 'base64').toString('utf8')) as { challenge?: Challenge; solution?: Solution }
    const c = v.challenge
    const s = v.solution
    if (!c || typeof c !== 'object' || !c.parameters || typeof c.signature !== 'string') return null
    if (!s || typeof s !== 'object' || !Number.isInteger(s.counter) || typeof s.derivedKey !== 'string') return null
    return { challenge: c, solution: s }
  } catch {
    return null
  }
}

export function createBotCheck(opts: BotCheckOptions): BotCheck {
  const ttlMs = opts.ttlMs ?? 10 * 60_000
  const min = opts.counterMin ?? 5_000
  const max = opts.counterMax ?? 20_000
  // Spent challenges (by signature) until they would have expired anyway.
  const spent = new Map<string, number>()

  function prune(t: number) {
    for (const [k, until] of spent) if (until <= t) spent.delete(k)
  }

  return {
    challenge: () =>
      createChallenge({
        algorithm: 'SHA-256',
        cost: 1,
        counter: randomInt(min, max),
        deriveKey,
        expiresAt: new Date(Date.now() + ttlMs),
        hmacSignatureSecret: opts.secret,
        hmacKeySignatureSecret: opts.keySecret,
      }),

    async verify(payload) {
      const p = decode(payload)
      const sig = p?.challenge.signature
      if (!p || !sig) return false
      const t = Date.now()
      prune(t)
      if (spent.has(sig)) return false
      let ok = false
      try {
        const r = await verifySolution({ challenge: p.challenge, solution: p.solution, deriveKey, hmacSignatureSecret: opts.secret, hmacKeySignatureSecret: opts.keySecret })
        ok = r.verified && !r.expired
      } catch {
        ok = false
      }
      if (ok) spent.set(sig, t + ttlMs)
      return ok
    },
  }
}
