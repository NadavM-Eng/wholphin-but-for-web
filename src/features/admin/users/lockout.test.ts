// Which Jellyfin versions really lock an account after the wrong-password limit.
import { describe, expect, it } from 'vitest'
import { lockoutEnforced } from './lockout'

describe('lockoutEnforced', () => {
  it('is false on 10.x (the lock is never saved), true from 12, null when unknown', () => {
    expect(lockoutEnforced('10.11.11')).toBe(false)
    expect(lockoutEnforced('12.0.0')).toBe(true)
    expect(lockoutEnforced('12.4.1')).toBe(true)
    expect(lockoutEnforced(undefined)).toBeNull()
    expect(lockoutEnforced('nightly')).toBeNull()
  })
})
