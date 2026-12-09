// Tests for the sign-in page's people list: merging saved and public users, the name filter, the panel's row slot, the lock rule and the type-to-find key rule.
import { describe, expect, it } from 'vitest'
import type { SavedUser } from '../../stores/session'
import { asksForSecret, countTracks, filterPeople, mergeSignInPeople, panelSlot, type SignInPerson } from './signInPeople'
import { isTypingKey } from './useTypeToFind'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
const C = 'cccccccccccccccccccccccccccccccc'

const saved = (id: string, extra: Partial<SavedUser> = {}): SavedUser => ({
  id,
  serverId: 's',
  name: `saved-${id.slice(0, 1)}`,
  accessToken: 'tok',
  primaryImageTag: 'old',
  pin: null,
  requireLogin: false,
  lastUsed: 1,
  ...extra,
})

const person = (extra: Partial<SignInPerson> = {}): SignInPerson => ({ id: A, name: 'Sam', imageTag: null, saved: null, noPassword: false, ...extra })

describe('mergeSignInPeople', () => {
  it('lists saved users first, then public users not saved here', () => {
    const out = mergeSignInPeople([saved(B)], [{ Id: A, Name: 'Dana' }, { Id: B, Name: 'Bee' }])
    expect(out.map((p) => p.id)).toEqual([B, A])
    expect(out[0].saved?.id).toBe(B)
    expect(out[1].saved).toBeNull()
  })

  it("takes the server's current picture for a saved user and marks people without a password", () => {
    const out = mergeSignInPeople([saved(B)], [{ Id: B, PrimaryImageTag: 'new', HasPassword: false }, { Id: C, HasPassword: true }])
    expect(out[0].imageTag).toBe('new')
    expect(out[0].noPassword).toBe(true)
    expect(out[1].noPassword).toBe(false)
  })

  it('normalizes dashed ids and skips entries without one', () => {
    const dashed = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    const out = mergeSignInPeople([saved(A)], [{ Id: dashed, Name: 'Sam' }, { Name: 'nobody' }])
    expect(out).toHaveLength(1)
  })
})

describe('filterPeople', () => {
  const people = [person({ id: A, name: 'Dana' }), person({ id: B, name: 'דניאל' }), person({ id: C, name: 'José' })]

  it('keeps everyone for an empty or blank query', () => {
    expect(filterPeople(people, '  ')).toHaveLength(3)
  })

  it('matches anywhere in the name, ignoring case and accents', () => {
    expect(filterPeople(people, 'DA').map((p) => p.name)).toEqual(['Dana'])
    expect(filterPeople(people, 'jose').map((p) => p.name)).toEqual(['José'])
    expect(filterPeople(people, 'ני').map((p) => p.name)).toEqual(['דניאל'])
  })

  it('returns nothing when no name matches', () => {
    expect(filterPeople(people, 'zz')).toEqual([])
  })
})

describe('countTracks', () => {
  it('counts the columns wider than zero (auto-fit collapses empty ones)', () => {
    expect(countTracks('120px 120px 120px 0px 0px')).toBe(3)
    expect(countTracks(' 104px ')).toBe(1)
    expect(countTracks('none')).toBe(0)
  })
})

describe('panelSlot', () => {
  it('puts the panel after the chosen circle’s row', () => {
    // 8 across, person 10 is on the second row: the panel comes after cell 16
    expect(panelSlot(10, 8, 29)).toBe(16)
    expect(panelSlot(0, 8, 29)).toBe(8)
  })

  it('never goes past the last cell', () => {
    expect(panelSlot(27, 8, 29)).toBe(29)
    expect(panelSlot(2, 8, 4)).toBe(4)
  })

  it('treats a column count below one as one', () => {
    expect(panelSlot(3, 0, 10)).toBe(4)
  })
})

describe('asksForSecret (the lock)', () => {
  it('locks people who are asked for a password', () => {
    expect(asksForSecret(person())).toBe(true)
    expect(asksForSecret(person({ noPassword: true }))).toBe(false)
  })

  it('does not lock a saved user whose sign-in still works, unless a PIN guards it', () => {
    expect(asksForSecret(person({ saved: saved(A) }))).toBe(false)
    expect(asksForSecret(person({ saved: saved(A, { pin: '1234' }) }))).toBe(true)
  })

  it('locks a saved user who must sign in again (token gone or Require login)', () => {
    expect(asksForSecret(person({ saved: saved(A, { accessToken: null }) }))).toBe(true)
    expect(asksForSecret(person({ saved: saved(A, { requireLogin: true }) }))).toBe(true)
    expect(asksForSecret(person({ saved: saved(A, { accessToken: null }), noPassword: true }))).toBe(false)
  })
})

describe('isTypingKey', () => {
  const k = (key: string, mods: Partial<KeyboardEvent> = {}) =>
    isTypingKey({ key, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, ...mods })

  it('accepts one visible character in any script', () => {
    expect(k('d')).toBe(true)
    expect(k('א')).toBe(true)
    expect(k('7')).toBe(true)
  })

  it('refuses shortcuts, Space, named keys and composition', () => {
    expect(k('d', { ctrlKey: true })).toBe(false)
    expect(k('d', { metaKey: true })).toBe(false)
    expect(k(' ')).toBe(false)
    expect(k('Enter')).toBe(false)
    expect(k('ArrowDown')).toBe(false)
    expect(k('d', { isComposing: true })).toBe(false)
  })
})
