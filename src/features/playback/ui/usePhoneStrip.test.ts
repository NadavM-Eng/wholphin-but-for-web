import { describe, expect, it } from 'vitest'
import { PHONE_STRIP_QUERY } from './usePhoneStrip'

describe('PHONE_STRIP_QUERY (the phone strip and the phone subtitle minimum)', () => {
  it('asks for a touch screen in every alternative: a small desktop window with a mouse keeps the desktop look', () => {
    const parts = PHONE_STRIP_QUERY.split(',').map((s) => s.trim())
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) expect(part).toContain('(pointer: coarse)')
  })
})
