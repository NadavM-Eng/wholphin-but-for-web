// Tests for the Avatar initial.
import { describe, expect, it } from 'vitest'
import { initialOf } from './Avatar'

describe('initialOf', () => {
  it('upper-cases the first letter', () => {
    expect(initialOf('alex')).toBe('A')
    expect(initialOf('  sam')).toBe('S')
  })
  it('handles empty names and surrogate pairs', () => {
    expect(initialOf('')).toBe('?')
    expect(initialOf('\u{1F600}x')).toBe('\u{1F600}')
  })
})
