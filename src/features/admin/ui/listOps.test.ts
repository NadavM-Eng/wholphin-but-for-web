// Unit tests for the form kit's list helpers.
import { describe, expect, it } from 'vitest'
import { addTags, moveItem, splitTags, toggleValue } from './listOps'

describe('toggleValue', () => {
  it('adds and removes', () => {
    expect(toggleValue(['a'], 'b', true)).toEqual(['a', 'b'])
    expect(toggleValue(['a', 'b'], 'a', false)).toEqual(['b'])
    expect(toggleValue(['a'], 'a', true)).toEqual(['a'])
  })
})

describe('moveItem', () => {
  it('moves one place and stops at the ends', () => {
    expect(moveItem([1, 2, 3], 1, -1)).toEqual([2, 1, 3])
    expect(moveItem([1, 2, 3], 1, 1)).toEqual([1, 3, 2])
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3])
    expect(moveItem([1, 2, 3], 2, 1)).toEqual([1, 2, 3])
  })
})

describe('tags', () => {
  it('splits at commas and line breaks', () => {
    expect(splitTags(' a, b;c\n\n d ,')).toEqual(['a', 'b', 'c', 'd'])
  })
  it('skips duplicates and reports rejected ones', () => {
    const r = addTags(['en'], 'EN, de, x1', (t) => /^[a-z]+$/i.test(t))
    expect(r.tags).toEqual(['en', 'de'])
    expect(r.rejected).toEqual(['x1'])
  })
})
