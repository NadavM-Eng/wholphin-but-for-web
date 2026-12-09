// Tests of the sign-up pages' plain parts: the stored request, taking a ticket out of a set-up link, which view a status leads to, the form's checks, "2 hours ago" and the rename rule.
import type { TFunction } from 'i18next'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SignupStatus } from '../../api/signup'
import { clearStoredRequest, readStoredRequest, storeRequest, takeTicketFromAddress } from './signupStore'
import { checkSignupForm, languageOrder, limitMessage, requestCardShows, sentAgo, viewOf, waitText, wasRenamed } from './signupView'

const TICKET = 'T'.repeat(43)
const status = (over: Partial<SignupStatus>): SignupStatus => ({ kind: 'signup', state: 'pending', username: null, linkExpired: false, linkAsked: false, ...over })

describe('the stored request', () => {
  afterEach(() => clearStoredRequest())

  it('keeps one request and reads it back, refusing broken entries', () => {
    expect(readStoredRequest()).toBeNull()
    storeRequest({ ticket: TICKET, kind: 'signup', askedName: 'Dana', language: 'he', sentAt: 5 })
    expect(readStoredRequest()).toEqual({ ticket: TICKET, kind: 'signup', askedName: 'Dana', language: 'he', sentAt: 5 })
    localStorage.setItem('wholphin.signup.v1', JSON.stringify({ ticket: 'short', kind: 'signup', askedName: '' }))
    expect(readStoredRequest()).toBeNull()
    localStorage.setItem('wholphin.signup.v1', '{not json')
    expect(readStoredRequest()).toBeNull()
  })

  it('takes the ticket out of the address at once, keeping path and query', () => {
    const replaceState = vi.fn()
    const got = takeTicketFromAddress({ hash: `#t=${TICKET}`, pathname: '/signup/finish', search: '?x=1' }, { replaceState, state: { idx: 3 } })
    expect(got).toBe(TICKET)
    expect(replaceState).toHaveBeenCalledWith({ idx: 3 }, '', '/signup/finish?x=1')
  })

  it('leaves an address without a ticket alone', () => {
    const replaceState = vi.fn()
    expect(takeTicketFromAddress({ hash: '#t=short', pathname: '/signup', search: '' }, { replaceState, state: null })).toBeNull()
    expect(takeTicketFromAddress({ hash: '', pathname: '/signup', search: '' }, { replaceState, state: null })).toBeNull()
    expect(replaceState).not.toHaveBeenCalled()
  })
})

describe('which view a status leads to', () => {
  it('maps every state', () => {
    expect(viewOf(status({ state: 'pending' }))).toBe('waiting')
    expect(viewOf(status({ state: 'approved' }))).toBe('choose-password')
    expect(viewOf(status({ state: 'approved', linkExpired: true }))).toBe('link-expired')
    expect(viewOf(status({ state: 'rejected' }))).toBe('rejected')
    expect(viewOf(status({ state: 'expired' }))).toBe('no-answer')
    expect(viewOf(status({ state: 'done' }))).toBe('finished')
    expect(viewOf(status({ state: 'withdrawn' }))).toBe('gone')
    expect(viewOf('gone')).toBe('gone')
  })
})

describe('the form checks', () => {
  it('asks for 2 to 32 characters, allowed characters and a note', () => {
    expect(checkSignupForm({ username: 'D', note: 'x' })).toEqual({ username: 'length' })
    expect(checkSignupForm({ username: 'Dana#1', note: 'x' })).toEqual({ username: 'chars' })
    expect(checkSignupForm({ username: 'דנה כהן', note: '  ' })).toEqual({ note: 'missing' })
    expect(checkSignupForm({ username: 'Dana', note: 'x'.repeat(301) })).toEqual({ note: 'long' })
    expect(checkSignupForm({ username: ' Dana ', note: 'Avi’s sister' })).toEqual({})
  })
})

describe('words for the page', () => {
  it('says how long ago, in the page language', () => {
    const now = Date.UTC(2026, 11, 8, 12)
    expect(sentAgo(now - 2 * 3_600_000, now, 'en')).toBe('2 hours ago')
    expect(sentAgo(now - 3 * 86_400_000, now, 'en')).toBe('3 days ago')
    expect(sentAgo(now - 10_000, now, 'en')).toBe('this minute')
    expect(sentAgo(now - 2 * 3_600_000, now, 'he')).toMatch(/שעתיים|2/)
  })

  it('notices a new name, ignoring case', () => {
    expect(wasRenamed('Dana', 'Dana B')).toBe(true)
    expect(wasRenamed('dana', 'Dana')).toBe(false)
    expect(wasRenamed('', 'Dana')).toBe(false)
  })
})

describe('the sign-in page while a request waits (flow test G07)', () => {
  const st = (state: SignupStatus['state'], extra: Partial<SignupStatus> = {}) => ({ state, ...extra }) as SignupStatus
  it('the card takes the place of "Create an account" while it shows', () => {
    expect(requestCardShows(false, undefined, false)).toBe(false)
    // loading: the card is about to show; the button must not flash in
    expect(requestCardShows(true, undefined, false)).toBe(true)
    expect(requestCardShows(true, st('pending'), false)).toBe(true)
    expect(requestCardShows(true, st('approved', { linkExpired: false }), false)).toBe(true)
    expect(requestCardShows(true, st('rejected'), false)).toBe(true)
    expect(requestCardShows(true, st('expired'), false)).toBe(true)
  })
  it('the button comes back once nothing is left to show', () => {
    expect(requestCardShows(true, st('done'), false)).toBe(false)
    expect(requestCardShows(true, 'gone', false)).toBe(false)
    expect(requestCardShows(true, undefined, true)).toBe(false)
  })
})

describe('the language buttons (flow test G08)', () => {
  it('put English first, then the others as listed', () => {
    expect(languageOrder(['he', 'en'])).toEqual(['en', 'he'])
    expect(languageOrder(['en', 'he'])).toEqual(['en', 'he'])
    expect(languageOrder(['he', 'ar', 'en'])).toEqual(['en', 'he', 'ar'])
    expect(languageOrder(['he'])).toEqual(['he'])
  })
})

describe('the wait after too many requests (owner: the real wait, not always tomorrow)', () => {
  it('rounds up to minutes, hours or days in the page language', () => {
    expect(waitText(40 * 60, 'en')).toBe('in 40 minutes')
    expect(waitText(30, 'en')).toBe('in 1 minute')
    expect(waitText(2 * 3600 - 60, 'en')).toBe('in 2 hours')
    expect(waitText(20 * 3600, 'en')).toBe('in 20 hours')
    expect(waitText(30 * 3600, 'en')).toBe('in 2 days')
    expect(waitText(40 * 60, 'he')).toBe('בעוד 40 דקות')
  })
  it('falls back to the old line when the server gave no wait', () => {
    const t = ((k: string, o?: Record<string, string>) => (o ? `${k}(${o.when})` : k)) as unknown as TFunction
    expect(limitMessage(t, 2400, 'en')).toBe('web_signup_err_limit_wait(in 40 minutes)')
    expect(limitMessage(t, null, 'en')).toBe('web_signup_err_limit')
  })
})
