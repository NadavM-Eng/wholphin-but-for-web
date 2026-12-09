// Tests of the add-on probe's per-tab memory: one answer per server and user, "not installed" included.
import { afterEach, describe, expect, it } from 'vitest'
import { readProbe, writeProbe } from './api'

afterEach(() => sessionStorage.clear())

describe('add-on probe memory', () => {
  it('keeps "not installed" (null) as an answer, so the next load does not ask again', () => {
    writeProbe('["s1","u1"]', null)
    const got = readProbe('["s1","u1"]')
    expect(got?.data).toBeNull()
    expect(typeof got?.at).toBe('number')
  })

  it('keeps the settings of an installed plugin', () => {
    writeProbe('["s1","u1"]', { CalendarPageEnabled: true })
    expect(readProbe('["s1","u1"]')?.data).toEqual({ CalendarPageEnabled: true })
  })

  it('does not hand one user\'s answer to another user or server', () => {
    writeProbe('["s1","u1"]', null)
    expect(readProbe('["s1","u2"]')).toBeNull()
    expect(readProbe('["s2","u1"]')).toBeNull()
  })

  it('ignores a broken entry', () => {
    sessionStorage.setItem('wholphin.enhancedConfig.v1', '{not json')
    expect(readProbe('["s1","u1"]')).toBeNull()
  })
})
