// Tests for the admin Pager's paging math.
import { describe, expect, it } from 'vitest'
import { clampPage, isPageSize, pageAfterSizeChange, pageCount } from './pagerMath'

describe('pagerMath', () => {
  it('counts pages, at least one', () => {
    expect(pageCount(0, 30)).toBe(1)
    expect(pageCount(30, 30)).toBe(1)
    expect(pageCount(31, 30)).toBe(2)
    expect(pageCount(21480, 30)).toBe(716)
  })
  it('clamps the page', () => {
    expect(clampPage(0, 100, 30)).toBe(1)
    expect(clampPage(9, 100, 30)).toBe(4)
    expect(clampPage(NaN, 100, 30)).toBe(1)
    expect(clampPage(2.9, 100, 30)).toBe(2)
  })
  it('keeps the first visible row when the size changes', () => {
    expect(pageAfterSizeChange(3, 30, 60, 300)).toBe(2)
    expect(pageAfterSizeChange(1, 30, 120, 300)).toBe(1)
    expect(pageAfterSizeChange(10, 30, 120, 300)).toBe(3)
  })
  it('knows the allowed sizes', () => {
    expect(isPageSize(60)).toBe(true)
    expect(isPageSize(50)).toBe(false)
  })
})
