// Tests for the people choice: toggling, the shorter form, events without a person, the address and the summary.
import { describe, expect, it } from 'vitest'
import { ALL_PEOPLE, includesPerson, normalizeChoice, parsePeople, peopleParams, peopleSummary, singlePerson, togglePerson } from './peopleChoice'

const id = (n: number) => n.toString(16).padStart(32, '0')
const ALL = [id(1), id(2), id(3), id(4), id(5)]

describe('people choice', () => {
  it('unticking one person from everyone keeps everyone except them', () => {
    const c = togglePerson(ALL_PEOPLE, id(2), ALL)
    expect(c).toEqual({ kind: 'except', ids: [id(2)] })
    expect(includesPerson(c, id(1))).toBe(true)
    expect(includesPerson(c, id(2))).toBe(false)
    expect(togglePerson(c, id(2), ALL)).toEqual(ALL_PEOPLE)
  })
  it('turns into "only" once fewer are kept than left out, and back to everyone when all are ticked', () => {
    let c = togglePerson(ALL_PEOPLE, id(1), ALL)
    c = togglePerson(c, id(2), ALL)
    c = togglePerson(c, id(3), ALL)
    expect(c).toEqual({ kind: 'only', ids: [id(4), id(5)] })
    expect(normalizeChoice({ kind: 'only', ids: ALL }, ALL)).toEqual(ALL_PEOPLE)
    expect(singlePerson({ kind: 'only', ids: [id(4)] })).toBe(id(4))
  })
  it('keeps events without a person only when everyone is chosen', () => {
    expect(includesPerson(ALL_PEOPLE, null)).toBe(true)
    expect(includesPerson({ kind: 'except', ids: [id(1)] }, null)).toBe(false)
  })
  it('round-trips through the address and ignores anything that is not an id', () => {
    expect(parsePeople(`${id(1)},${id(2)}`, null)).toEqual({ kind: 'only', ids: [id(1), id(2)] })
    expect(parsePeople(null, `${id(3)},nope`)).toEqual({ kind: 'except', ids: [id(3)] })
    expect(parsePeople('x', null)).toEqual(ALL_PEOPLE)
    expect(parsePeople(peopleParams({ kind: 'only', ids: [] }).only, null)).toEqual({ kind: 'only', ids: [] })
    expect(peopleParams({ kind: 'except', ids: [id(3)] })).toEqual({ only: null, except: id(3) })
  })
  it('sums the choice up', () => {
    const name = (x: string) => (x === id(2) ? 'Test' : 'Sam')
    expect(peopleSummary(ALL_PEOPLE, name).key).toBe('web_admin_kit_people_all')
    expect(peopleSummary({ kind: 'except', ids: [id(2)] }, name)).toEqual({ key: 'web_admin_kit_people_except_one', p1: 'Test' })
    expect(peopleSummary({ kind: 'only', ids: [id(1), id(3), id(4)] }, name)).toEqual({ key: 'web_admin_kit_people_some', count: 3 })
    expect(peopleSummary({ kind: 'only', ids: [id(1)] }, name)).toEqual({ key: 'web_admin_kit_people_one', p1: 'Sam' })
  })
})
