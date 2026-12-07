import { describe, expect, it } from 'vitest'
import { halfHours, hoursText, parseHours } from './timeText'

describe('time text', () => {
  it('writes hours as hh:mm', () => {
    expect(hoursText(16.5)).toBe('16:30')
    expect(hoursText(0)).toBe('00:00')
    expect(hoursText(24)).toBe('24:00')
  })
  it('reads what people type', () => {
    expect(parseHours('16')).toBe(16)
    expect(parseHours('16:30')).toBe(16.5)
    expect(parseHours('1630')).toBe(16.5)
    expect(parseHours('4:30 pm')).toBe(16.5)
    expect(parseHours('12am')).toBe(0)
    expect(parseHours('24:00')).toBe(24)
    expect(parseHours('25')).toBeNull()
    expect(parseHours('9:75')).toBeNull()
    expect(parseHours('soon')).toBeNull()
  })
  it('lists half hours', () => {
    expect(halfHours(1, 3)).toEqual([1, 1.5, 2, 2.5, 3])
  })
})
