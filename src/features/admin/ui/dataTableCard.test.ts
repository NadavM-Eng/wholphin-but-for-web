// Tests for the phone card of the admin table: which cells count as empty (a card leaves their line out).
import { describe, expect, it } from 'vitest'
import { isEmptyCell } from './DataTable'

describe('isEmptyCell', () => {
  it('treats no node, false, an empty string and a lone dash as empty, and text or numbers as content', () => {
    expect(isEmptyCell(null)).toBe(true)
    expect(isEmptyCell(undefined)).toBe(true)
    expect(isEmptyCell(false)).toBe(true)
    expect(isEmptyCell('')).toBe(true)
    expect(isEmptyCell([null, ''])).toBe(true)
    // the tables' dash for "none"
    expect(isEmptyCell('–')).toBe(true)
    expect(isEmptyCell('Signed in')).toBe(false)
    expect(isEmptyCell(0)).toBe(false)
    expect(isEmptyCell(['', 'x'])).toBe(false)
  })
})
