import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import { SessionError } from '../../api/session'
import { hasArrowKeys, isPinLongEnough, pinKeyFor, profileProtectionOf } from './pin'
import { addServerErrorMessage, errorDetail, fieldNeedsCentering, hasNoPassword, peopleListError, safeNext } from './setupHelpers'

// Echo translator: "key" or "key(p1)".
const t = ((key: string, opts?: { p1?: string }) => (opts?.p1 != null ? `${key}(${opts.p1})` : key)) as unknown as TFunction

describe('pin', () => {
  it('maps keys to PIN characters', () => {
    expect(pinKeyFor('ArrowUp')).toBe('U')
    expect(pinKeyFor('ArrowRight')).toBe('R')
    expect(pinKeyFor('ArrowDown')).toBe('D')
    expect(pinKeyFor('ArrowLeft')).toBe('L')
    expect(pinKeyFor('7')).toBe('7')
    expect(pinKeyFor('a')).toBeNull()
    expect(pinKeyFor('Enter')).toBeNull()
  })

  it('requires 4 keys', () => {
    expect(isPinLongEnough('12U')).toBe(false)
    expect(isPinLongEnough('12UL')).toBe(true)
  })

  it('keeps the arrow row on touch only for a PIN that holds arrows (flow test F10)', () => {
    expect(hasArrowKeys('1234')).toBe(false)
    expect(hasArrowKeys('12UL')).toBe(true)
    expect(hasArrowKeys(null)).toBe(false)
  })

  it('derives protection login > pin > none', () => {
    expect(profileProtectionOf({ pin: '1234', requireLogin: true })).toBe('LOGIN')
    expect(profileProtectionOf({ pin: '1234', requireLogin: false })).toBe('PIN')
    expect(profileProtectionOf({ pin: '  ', requireLogin: false })).toBe('NONE')
  })
})

describe('setup helpers', () => {
  it('a user has no password only when the server says so', () => {
    expect(hasNoPassword({ HasPassword: false })).toBe(true)
    expect(hasNoPassword({ HasPassword: true })).toBe(false)
    // an older or stripped-down answer: assume a password, the login dialog opens
    expect(hasNoPassword({})).toBe(false)
    expect(hasNoPassword({ HasPassword: null })).toBe(false)
  })

  it('accepts only in-app next targets', () => {
    expect(safeNext('/item/1?x=2')).toBe('/item/1?x=2')
    expect(safeNext('//evil.example')).toBeNull()
    expect(safeNext('https://evil.example')).toBeNull()
    expect(safeNext('/setup/users')).toBeNull()
    expect(safeNext('/\\evil.example/x')).toBeNull()
    expect(safeNext('/\t/evil.example')).toBeNull()
    expect(safeNext('/search?q=a\\b')).toBe('/search?q=a\\b')
    expect(safeNext(null)).toBeNull()
  })

  it('formats add-server errors as upstream, with a plain first line (flow test F17)', () => {
    const err = new SessionError('unreachable', undefined, {
      tried: [
        { address: 'https://x:8920', issues: ['unreachable', 'invalid-server-info'] },
        { address: 'http://x:8096', issues: ['invalid-server-info'] },
      ],
    })
    expect(addServerErrorMessage(t, err)).toBe(
      'web_add_server_not_found\n\u2066https://x:8920\u2069 - web_error_unable_to_connect\n\u2066http://x:8096\u2069 - web_error_invalid_server_info',
    )
    expect(addServerErrorMessage(t, new SessionError('invalid-response'))).toBe('web_error_invalid_response')
  })

  it('says in plain words why the list of people is missing (never "timeout of 30000ms exceeded")', () => {
    expect(peopleListError(t, new SessionError('unreachable', 'timeout of 30000ms exceeded'))).toBe('web_login_list_no_answer')
    expect(peopleListError(t, new SessionError('unreachable', 'Network Error'))).toBe('web_login_list_no_answer')
    expect(peopleListError(t, new SessionError('invalid-response'))).toBe('web_login_list_failed')
    expect(peopleListError(t, new Error('boom'))).toBe('web_login_list_failed')
  })

  it('scrolls the password field to the middle unless it already sits there (owner)', () => {
    // 1080 high: a field at the bottom edge, below the fold, near the top: scroll; in the middle band: stay
    expect(fieldNeedsCentering(1000, 48, 1080)).toBe(true)
    expect(fieldNeedsCentering(1300, 48, 1080)).toBe(true)
    expect(fieldNeedsCentering(100, 48, 1080)).toBe(true)
    expect(fieldNeedsCentering(500, 48, 1080)).toBe(false)
    expect(fieldNeedsCentering(700, 48, 1080)).toBe(false)
  })

  it('shows readable details for message-less errors', () => {
    expect(errorDetail(t, new SessionError('invalid-response'))).toBe('web_error_invalid_response')
    expect(errorDetail(t, new SessionError('unreachable', 'Network Error'))).toBe('Network Error')
  })
})
