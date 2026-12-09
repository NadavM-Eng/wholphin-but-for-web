// Tests for the direction isolates.
import { describe, expect, it } from 'vitest'
import { isolate, ltr } from './bidi'

describe('bidi', () => {
  it('wraps a value in an isolate that ends with PDI', () => {
    expect(isolate('Robin')).toBe('⁨Robin⁩')
    expect(ltr('-1')).toBe('⁦-1⁩')
  })
})
