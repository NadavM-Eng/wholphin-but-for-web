// The Seerr access API's error type: the server's `{ code, message }` with its HTTP status, plus two client-only codes.
import { SEERR_ACCESS_ERRORS, type SeerrAccessErrorCode } from './types'

/** `network`: no answer at all. `unknown` is in the server's list too, for an answer that is not this API's shape. */
export type SeerrAccessClientErrorCode = SeerrAccessErrorCode | 'network'

/** The status our server answers each code with (the mock uses the same). */
export const SEERR_ACCESS_ERROR_STATUS: Record<SeerrAccessErrorCode, number> = {
  bad_key: 400,
  unreachable: 502,
  env_key: 409,
  not_configured: 409,
  csrf_on: 409,
  jellyfin_login_off: 409,
  unsafe: 409,
  user_gone: 410,
  not_eligible: 409,
  account_conflict: 409,
  too_soon: 409,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 400,
  rate_limited: 429,
  cross_origin: 403,
  too_many: 409,
  unknown: 0,
}

export class SeerrAccessError extends Error {
  readonly code: SeerrAccessClientErrorCode
  readonly status: number
  /** Same shape as SeerrError and SignupError: the shared QueryClient's retry rule reads `response.status`. */
  readonly response: { status: number }
  /** For `rate_limited`: how long the server asks to wait (its Retry-After), when it said. */
  readonly retryAfterS: number | null
  constructor(code: SeerrAccessClientErrorCode, message: string, status?: number, retryAfterS: number | null = null) {
    super(message)
    this.name = 'SeerrAccessError'
    this.code = code
    this.status = status ?? (code === 'network' ? 0 : SEERR_ACCESS_ERROR_STATUS[code])
    this.response = { status: this.status }
    this.retryAfterS = retryAfterS
  }
}

export function isSeerrAccessErrorCode(v: unknown): v is SeerrAccessErrorCode {
  return typeof v === 'string' && (SEERR_ACCESS_ERRORS as readonly string[]).includes(v)
}

/** True for a SeerrAccessError, optionally of one of the given codes. */
export function isSeerrAccessError(e: unknown, ...codes: SeerrAccessClientErrorCode[]): e is SeerrAccessError {
  return e instanceof SeerrAccessError && (codes.length === 0 || codes.includes(e.code))
}
