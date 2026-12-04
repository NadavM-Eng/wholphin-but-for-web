// Tests for the admin gate logic.
import { describe, expect, it } from 'vitest'
import { gateDecision, isAdministrator, isForbiddenError } from './gate'

const admin = { Policy: { IsAdministrator: true } } as never
const user = { Policy: { IsAdministrator: false } } as never

describe('isAdministrator', () => {
  it('is true only for IsAdministrator === true', () => {
    expect(isAdministrator(admin)).toBe(true)
    expect(isAdministrator(user)).toBe(false)
    expect(isAdministrator({} as never)).toBe(false)
    expect(isAdministrator(null)).toBe(false)
    expect(isAdministrator(undefined)).toBe(false)
  })
})

describe('gateDecision', () => {
  it('trusts the fresh answer over the cached policy', () => {
    expect(gateDecision({ cached: true, fresh: user, failed: false })).toBe('denied')
    expect(gateDecision({ cached: false, fresh: admin, failed: false })).toBe('allowed')
  })
  it('lets a cached administrator in while the refetch runs, and makes others wait', () => {
    expect(gateDecision({ cached: true, fresh: undefined, failed: false })).toBe('allowed')
    expect(gateDecision({ cached: false, fresh: undefined, failed: false })).toBe('checking')
  })
  it('falls back to the cached policy when the refetch fails', () => {
    expect(gateDecision({ cached: true, fresh: undefined, failed: true })).toBe('allowed')
    expect(gateDecision({ cached: false, fresh: undefined, failed: true })).toBe('denied')
  })
})

describe('isForbiddenError', () => {
  it('recognizes a 403 response only', () => {
    expect(isForbiddenError({ response: { status: 403 } })).toBe(true)
    expect(isForbiddenError({ response: { status: 401 } })).toBe(false)
    expect(isForbiddenError(new Error('x'))).toBe(false)
    expect(isForbiddenError(null)).toBe(false)
  })
})
