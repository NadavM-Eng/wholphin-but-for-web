// Unit tests of the Users helpers: active sessions, search and filters, the "last seen" order, counts, the bit-rate and hour conversions.
import { describe, expect, it } from 'vitest'
import { activeUserIds, bitsToMbit, countUsers, hourText, mbitToBits, sameUser, selectUsers, toUserRow } from './usersModel'

const user = (Id: string, Name: string, policy: Record<string, unknown> = {}, LastActivityDate?: string) => ({ Id, Name, LastActivityDate, Policy: { AuthenticationProviderId: 'a', PasswordResetProviderId: 'b', ...policy } })

describe('users list', () => {
  const active = activeUserIds([{ UserId: 'B-2', IsActive: true }, { UserId: 'c3', IsActive: false }])
  const rows = [
    user('a1', 'Zoë', { IsAdministrator: true }, '2026-12-01T10:00:00Z'),
    user('b2', 'Avery', {}, '2026-11-01T10:00:00Z'),
    user('c3', 'Casey', { IsDisabled: true, EnableAllFolders: false, EnabledFolders: ['x', 'y'] }, '2026-12-03T10:00:00Z'),
    user('d4', 'Drew', { IsHidden: true }),
  ].map((u) => toUserRow(u, active))

  it('active comes from sessions that are active; ids compare without dashes or case', () => {
    expect([...active]).toEqual(['b2'])
    expect(rows.find((r) => r.id === 'b2')?.active).toBe(true)
  })

  it('last seen: active first, then newest, never seen last; by name otherwise', () => {
    expect(selectUsers(rows, '', 'all', 'seen').map((r) => r.name)).toEqual(['Avery', 'Casey', 'Zoë', 'Drew'])
    expect(selectUsers(rows, '', 'all', 'name').map((r) => r.name)).toEqual(['Avery', 'Casey', 'Drew', 'Zoë'])
  })

  it('search ignores case and accents; filters pick their group', () => {
    expect(selectUsers(rows, 'zoe', 'all', 'name').map((r) => r.name)).toEqual(['Zoë'])
    expect(selectUsers(rows, '', 'admins', 'name').map((r) => r.name)).toEqual(['Zoë'])
    expect(selectUsers(rows, '', 'disabled', 'name').map((r) => r.name)).toEqual(['Casey'])
    expect(selectUsers(rows, '', 'hidden', 'name').map((r) => r.name)).toEqual(['Drew'])
    expect(selectUsers(rows, '', 'active', 'name').map((r) => r.name)).toEqual(['Avery'])
  })

  it('counts and library access', () => {
    expect(countUsers(rows)).toEqual({ total: 4, active: 1, admins: 1, disabled: 1 })
    const casey = rows.find((r) => r.name === 'Casey')!
    expect([casey.allFolders, casey.folders]).toEqual([false, 2])
  })
})

describe('conversions', () => {
  it('streaming limit: bits on the server, Mbit/s on the page, 0 = no limit', () => {
    expect(bitsToMbit(20_000_000)).toBe(20)
    expect(bitsToMbit(0)).toBeNull()
    expect(mbitToBits(1.5)).toBe(1_500_000)
    expect(mbitToBits(null)).toBe(0)
  })

  it('schedule hours are decimals', () => {
    expect(hourText(21.5)).toBe('21:30')
    expect(hourText(0)).toBe('00:00')
  })

  it('sameUser compares normalised ids', () => {
    expect(sameUser('AB-CD', 'abcd')).toBe(true)
    expect(sameUser(null, null)).toBe(false)
  })
})
