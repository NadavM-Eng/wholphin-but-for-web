// Tests of the quick-action registry rules: defaults, unknown ids dropped, order kept, availability by shipped subject.
import { describe, expect, it } from 'vitest'
import { DEFAULT_QUICK_ACTIONS, QUICK_ACTIONS, isActionAvailable, quickActionById, resolveQuickActions } from './quickActions'
import { SUBJECTS } from './subjects'

describe('resolveQuickActions', () => {
  it('gives the default set when nothing was saved', () => {
    expect(resolveQuickActions(undefined)).toEqual([...DEFAULT_QUICK_ACTIONS])
    expect(resolveQuickActions(null)).toEqual(['scan', 'addUser'])
  })
  it('keeps the saved order and drops unknown ids and repeats', () => {
    expect(resolveQuickActions(['restart', 'gone', 'scan', 'restart'])).toEqual(['restart', 'scan'])
  })
  it('keeps an empty choice empty', () => {
    expect(resolveQuickActions([])).toEqual([])
  })
})

describe('registry', () => {
  it('has unique ids and a label, an icon and a subject for each', () => {
    expect(new Set(QUICK_ACTIONS.map((a) => a.id)).size).toBe(QUICK_ACTIONS.length)
    for (const a of QUICK_ACTIONS) expect(a.labelKey && a.icon && a.subject).toBeTruthy()
  })
  it('shutdown and restart are danger actions behind a confirmation (board S-Overview-Users: no typed phrase)', () => {
    expect(quickActionById('restart')).toMatchObject({ kind: 'danger', confirm: expect.anything() })
    expect(quickActionById('shutdown')).toMatchObject({ kind: 'danger', confirm: expect.anything() })
    expect(quickActionById('shutdown')?.confirm?.typed).toBeUndefined()
  })
  it('Add user is unavailable until the Users subject ships', () => {
    const add = quickActionById('addUser')!
    expect(isActionAvailable(add, SUBJECTS.map((s) => (s.id === 'users' ? { ...s, shipped: false } : s)))).toBe(false)
    expect(isActionAvailable(add, SUBJECTS.map((s) => (s.id === 'users' ? { ...s, shipped: true } : s)))).toBe(true)
    expect(isActionAvailable(quickActionById('scan')!, SUBJECTS)).toBe(true)
  })
})
