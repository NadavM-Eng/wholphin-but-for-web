// The sign-up API's error type: the server's `{ code, message }` with its HTTP status, plus two client-only codes.
import { SIGNUP_ERROR_CODES, SIGNUP_ERROR_STATUS, type SignupErrorCode } from './types.ts'

/** `network`: no answer at all; `unknown`: an answer that is not the API's error shape. Neither comes from the server. */
export type SignupClientErrorCode = SignupErrorCode | 'network' | 'unknown'

export class SignupError extends Error {
  readonly code: SignupClientErrorCode
  readonly status: number
  /** Same shape as SeerrError: the shared QueryClient's retry rule reads `response.status` (no retry on 4xx). */
  readonly response: { status: number }
  /** For `rate_limited`: how long the server asks to wait (its Retry-After), when it said. */
  readonly retryAfterS: number | null
  constructor(code: SignupClientErrorCode, message: string, status?: number, retryAfterS: number | null = null) {
    super(message)
    this.name = 'SignupError'
    this.code = code
    this.status = status ?? (code === 'network' || code === 'unknown' ? 0 : SIGNUP_ERROR_STATUS[code])
    this.response = { status: this.status }
    this.retryAfterS = retryAfterS
  }
}

export function isSignupErrorCode(v: unknown): v is SignupErrorCode {
  return typeof v === 'string' && (SIGNUP_ERROR_CODES as readonly string[]).includes(v)
}

/** True for a SignupError, optionally of one of the given codes. */
export function isSignupError(e: unknown, ...codes: SignupClientErrorCode[]): e is SignupError {
  return e instanceof SignupError && (codes.length === 0 || codes.includes(e.code))
}
