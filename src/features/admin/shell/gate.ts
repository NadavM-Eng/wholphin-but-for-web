// Pure logic of the admin gate: who is an administrator, what the gate does while it checks, and what a 403 looks like.
import type { UserDto } from '@jellyfin/sdk/lib/generated-client/models'

/** `useSession()?.userDto` says administrator. */
export function isAdministrator(user: Pick<UserDto, 'Policy'> | null | undefined): boolean {
  return user?.Policy?.IsAdministrator === true
}

export type GateDecision = 'allowed' | 'denied' | 'checking'

/**
 * The admin area's gate. `fresh` is the answer of the refetch of /Users/Me made on entry; `failed` is true when that
 * refetch failed, in which case the session's cached policy decides (the server enforces the rights anyway).
 * While the refetch runs, a cached administrator already sees the page; anyone else waits for the answer.
 */
export function gateDecision(input: { cached: boolean; fresh: Pick<UserDto, 'Policy'> | undefined; failed: boolean }): GateDecision {
  if (input.fresh) return isAdministrator(input.fresh) ? 'allowed' : 'denied'
  if (input.failed) return input.cached ? 'allowed' : 'denied'
  return input.cached ? 'allowed' : 'checking'
}

/** An axios-style error with HTTP status 403. */
export function isForbiddenError(err: unknown): boolean {
  const status = (err as { response?: { status?: unknown } } | null | undefined)?.response?.status
  return status === 403
}
