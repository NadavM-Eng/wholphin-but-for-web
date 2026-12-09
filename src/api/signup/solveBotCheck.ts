// Solves the sign-up form's proof-of-work challenge in the browser (altcha-lib with WebCrypto, no worker, so the CSP needs nothing new) and packs the answer the server expects.
import type { SignupChallenge } from './types'

/** The `altcha` field: base64 of `{ challenge, solution }`. The mock's dummy challenge is answered without work. */
export async function solveBotCheck(challenge: SignupChallenge, signal?: AbortSignal): Promise<string> {
  if (challenge.signature === 'mock') return 'mock'
  // loaded only when someone actually sends the form
  const [{ solveChallenge }, { deriveKey }] = await Promise.all([import('altcha-lib'), import('altcha-lib/algorithms/web/sha')])
  const controller = new AbortController()
  signal?.addEventListener('abort', () => controller.abort())
  const solution = await solveChallenge({ challenge, deriveKey, controller, timeout: 60_000 })
  if (!solution) throw new Error('The check that you are a person did not finish')
  const json = JSON.stringify({ challenge, solution })
  return btoa(String.fromCharCode(...new TextEncoder().encode(json)))
}
