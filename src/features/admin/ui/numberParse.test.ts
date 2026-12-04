// Unit tests for NumberField parsing.
import { describe, expect, it } from 'vitest'
import { clampNumber, isPartialNumber, parseNumber } from './numberParse'

describe('parseNumber', () => {
  it('parses plain, negative and comma numbers', () => {
    expect(parseNumber('12')).toBe(12)
    expect(parseNumber(' -3.5 ')).toBe(-3.5)
    expect(parseNumber('2,5')).toBe(2.5)
  })
  it('returns null for empty or partial input', () => {
    expect(parseNumber('')).toBeNull()
    expect(parseNumber('-')).toBeNull()
    expect(parseNumber('abc')).toBeNull()
  })
  it('truncates when integer', () => {
    expect(parseNumber('7.9', { integer: true })).toBe(7)
  })
})

describe('clampNumber', () => {
  it('holds inside the range', () => {
    expect(clampNumber(5, { min: 10 })).toBe(10)
    expect(clampNumber(50, { max: 20 })).toBe(20)
    expect(clampNumber(15, { min: 10, max: 20 })).toBe(15)
  })
})

describe('isPartialNumber', () => {
  it('accepts growing input only', () => {
    expect(isPartialNumber('-')).toBe(true)
    expect(isPartialNumber('1.')).toBe(true)
    expect(isPartialNumber('1a')).toBe(false)
    expect(isPartialNumber('-', { min: 0 })).toBe(false)
    expect(isPartialNumber('1.5', { integer: true })).toBe(false)
  })
})
