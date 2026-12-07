// Tests for reading the saved admin display choices: unknown or broken values fall back to off.
import { describe, expect, it } from 'vitest'
import { parseSavedDisplay } from './displayStore'

describe('parseSavedDisplay', () => {
  it('keeps true only when it is saved as true', () => {
    expect(parseSavedDisplay('{"s:u":{"rowLines":true},"s:v":{"rowLines":"yes"}}')).toEqual({ 's:u': { rowLines: true }, 's:v': { rowLines: false } })
  })

  it('ignores broken or hostile text', () => {
    expect(parseSavedDisplay(null)).toEqual({})
    expect(parseSavedDisplay('not json')).toEqual({})
    expect(parseSavedDisplay('[1]')).toEqual({})
    expect(Object.keys(parseSavedDisplay('{"__proto__":{"rowLines":true}}'))).toEqual([])
  })
})
