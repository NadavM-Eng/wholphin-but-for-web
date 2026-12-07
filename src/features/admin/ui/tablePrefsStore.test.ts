// Tests for reading saved table choices: only well-formed values survive.
import { describe, expect, it } from 'vitest'
import { parseSavedTables } from './tablePrefsStore'

describe('parseSavedTables', () => {
  it('keeps well-formed choices and drops the rest', () => {
    const raw = JSON.stringify({ 's:u': { log: { order: ['a', 'b'], hidden: ['c'], widths: { a: 120, b: 'x' }, sort: { id: 'a', desc: true } }, bad: { order: [1] } } })
    expect(parseSavedTables(raw)).toEqual({ 's:u': { log: { order: ['a', 'b'], hidden: ['c'], widths: { a: 120 }, sort: { id: 'a', desc: true } }, bad: {} } })
  })
  it('survives broken text', () => {
    expect(parseSavedTables('nope')).toEqual({})
    expect(parseSavedTables('[]')).toEqual({})
  })
})
