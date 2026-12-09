// Unit tests of the admin size format: no ".00" on whole numbers, up to two decimals otherwise.
import { describe, expect, it } from 'vitest'
import { adminBytes } from './bytes'

describe('adminBytes', () => {
  it('drops the decimals of a whole number and keeps up to two otherwise', () => {
    expect(adminBytes(968 * 2 ** 30, 'en')).toBe('968 GiB')
    expect(adminBytes(156.84 * 2 ** 30, 'en')).toBe('156.84 GiB')
    expect(adminBytes(1.1 * 2 ** 40, 'en')).toBe('1.1 TiB')
    // from 1000 of a unit, the next one
    expect(adminBytes(1006.85 * 2 ** 30, 'en')).toBe('0.98 TiB')
    expect(adminBytes(512, 'en')).toBe('512 B')
  })
})
