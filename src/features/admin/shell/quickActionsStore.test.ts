// Tests of how the saved quick-action choices are read back from localStorage text.
import { describe, expect, it } from 'vitest'
import { parseSavedQuickActions, quickActionsKey } from './quickActionsStore'

describe('parseSavedQuickActions', () => {
  it('reads a map of string lists', () => {
    expect(parseSavedQuickActions('{"s:u":["scan","restart"]}')).toEqual({ 's:u': ['scan', 'restart'] })
  })
  it('ignores bad entries and bad JSON', () => {
    expect(parseSavedQuickActions('{"a":["x"],"b":[1],"c":"y"}')).toEqual({ a: ['x'] })
    expect(parseSavedQuickActions('nope')).toEqual({})
    expect(parseSavedQuickActions('[1]')).toEqual({})
    expect(parseSavedQuickActions(null)).toEqual({})
  })
  it('keys by server and user', () => {
    expect(quickActionsKey('srv', 'usr')).toBe('srv:usr')
  })
})

describe('parseSavedQuickActions and prototype keys', () => {
  it('skips __proto__ and constructor and never touches Object.prototype', () => {
    const out = parseSavedQuickActions('{"__proto__":["polluted"],"constructor":["x"],"ok":["scan"]}')
    expect(Object.keys(out)).toEqual(['ok'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.getPrototypeOf(out)).toBeNull()
  })
})
