// The "Someone wants to sign in as you" card: who asks in closed words, the typed code goes to Jellyfin with this session's own id, three wrong codes close it as Not me, and it leaves at expiry.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { QcPendingRequest } from '../../api/qcPopup/types'
import i18next from 'i18next'
import { initI18n } from '../../i18n'
import { QcRequestCard } from './QcRequestCard'
import { qcAskedAgo, qcDeviceLabel, qcTimeLeft } from './qcPopupText'

const authorize = vi.fn()
const settle = vi.fn()
vi.mock('../../api/session', () => ({ getSession: () => ({ api: { authorizationHeader: 'MediaBrowser Token="t"' }, user: { id: 'u1' } }) }))
vi.mock('../../api/qcPopup/client', () => ({ settleQcRequest: (...args: unknown[]) => settle(...args) }))
vi.mock('@jellyfin/sdk/lib/utils/api/authentication-api', () => ({
  getAuthenticationApi: () => ({ authorizeQuickConnect: (args: unknown) => authorize(args) }),
}))

const notFound = () => Object.assign(new Error('404'), { response: { status: 404 } })

beforeAll(async () => {
  await initI18n('en')
})
afterEach(() => {
  cleanup()
  authorize.mockReset()
  settle.mockReset()
  vi.useRealTimers()
})

const request = (over: Partial<QcPendingRequest> = {}): QcPendingRequest => ({
  id: 'r1',
  device: { browser: 'chrome', system: 'windows' },
  askedAt: Date.now() - 2 * 60_000,
  expiresAt: Date.now() + 8 * 60_000,
  home: false,
  ...over,
})
const field = () => screen.getByRole('textbox') as HTMLInputElement
const approveButton = () => screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement
const type = (v: string) => fireEvent.change(field(), { target: { value: v } })
const click = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el)
  })
}

describe('the sign-in request card', () => {
  it('says who it says it is in closed words, when, and the warning; no code is shown', () => {
    render(<QcRequestCard request={request({ home: true })} onEnded={vi.fn()} onExpired={vi.fn()} />)
    expect(screen.getByRole('dialog', { name: 'Someone wants to sign in as you' })).toBeTruthy()
    expect(screen.getByText(/^Says it is:/)).toBeTruthy()
    expect(screen.getByText('“Chrome on Windows”')).toBeTruthy()
    expect(screen.getByText('2 minutes ago')).toBeTruthy()
    expect(screen.getByText('On your home network')).toBeTruthy()
    expect(screen.getByText(/Nobody will ever ask you for it/)).toBeTruthy()
    expect(screen.getByText(/^Ends in 8:00$/)).toBeTruthy()
    // the field starts empty and nothing on the card is a 6-digit code
    expect(field().value).toBe('')
    expect(document.body.textContent).not.toMatch(/\d{6}/)
    // the designer's order: the warning under the field, then Not me before Approve
    const text = document.body.textContent ?? ''
    expect(text.indexOf('Only type a code')).toBeLessThan(text.indexOf('Not me'))
    expect(text.indexOf('Not me')).toBeLessThan(text.indexOf('Approve'))
  })

  it('shows the code in six boxes, left to right also in Hebrew', () => {
    render(<QcRequestCard request={request()} onEnded={vi.fn()} onExpired={vi.fn()} />)
    type('4829')
    const slots = [...document.querySelectorAll('[data-qc-code-slot]')].map((e) => e.getAttribute('data-qc-code-slot'))
    expect(slots).toEqual(['4', '8', '2', '9', '', ''])
    expect(document.querySelector('[data-qc-code]')?.getAttribute('dir')).toBe('ltr')
    expect(field().getAttribute('inputmode')).toBe('numeric')
    // typed, never suggested (security review 7, Q12)
    expect(field().getAttribute('autocomplete')).toBe('off')
  })

  it('in Hebrew, isolates the name in the page direction, in straight quotes', async () => {
    await act(async () => {
      await initI18n('he')
    })
    try {
      render(<QcRequestCard request={request({ device: { browser: 'safari', system: 'ios' } })} onEnded={vi.fn()} onExpired={vi.fn()} />)
      const name = document.querySelector('[data-qc-request-device]')
      expect(name?.tagName).toBe('BDI')
      expect(name?.getAttribute('dir')).toBe('rtl')
      // a Hebrew word first, so the quote marks touch Hebrew at both ends
      expect(name?.textContent).toBe('"דפדפן Safari ב־iPhone או iPad"')
      for (const d of [{ browser: 'chrome', system: 'tv' }, { browser: 'firefox', system: 'other' }, { browser: 'other', system: 'android' }, { browser: 'other', system: 'tv' }] as const)
        expect(qcDeviceLabel(i18next.t.bind(i18next), d)).toMatch(/^[\u0590-\u05FF]/)
    } finally {
      await act(async () => {
        await initI18n('en')
      })
    }
  })

  it('says nothing about the place unless both ends are at home', () => {
    render(<QcRequestCard request={request()} onEnded={vi.fn()} onExpired={vi.fn()} />)
    expect(screen.queryByText('On your home network')).toBeNull()
  })

  it('enables Approve only with 6 digits, and keeps digits only', () => {
    render(<QcRequestCard request={request()} onEnded={vi.fn()} onExpired={vi.fn()} />)
    expect(approveButton().getAttribute('aria-disabled')).toBe('true')
    type('12a3 4')
    expect(field().value).toBe('1234')
    expect(approveButton().getAttribute('aria-disabled')).toBe('true')
    type('4829131')
    expect(field().value).toBe('482913')
    expect(approveButton().getAttribute('aria-disabled')).toBeNull()
  })

  it('approves with this session\'s own user id, then tells our server', async () => {
    authorize.mockResolvedValue({ data: true })
    settle.mockResolvedValue({ pausedUntil: null })
    const onEnded = vi.fn()
    render(<QcRequestCard request={request()} onEnded={onEnded} onExpired={vi.fn()} />)
    type('482913')
    await click(approveButton())
    expect(authorize).toHaveBeenCalledWith({ code: '482913', userId: 'u1' })
    expect(settle).toHaveBeenCalledWith('MediaBrowser Token="t"', 'r1', 'approved')
    expect(onEnded).toHaveBeenCalledWith('approved', null)
  })

  it('says a wrong code does not match and how many tries are left, keeps the digits selected; the third closes it as Not me', async () => {
    authorize.mockRejectedValue(notFound())
    settle.mockResolvedValue({ pausedUntil: null })
    const onEnded = vi.fn()
    render(<QcRequestCard request={request()} onEnded={onEnded} onExpired={vi.fn()} />)
    type('111111')
    await click(approveButton())
    expect(screen.getByRole('alert').textContent).toMatch(/That code doesn't match.*2 tries left/)
    expect(field().value).toBe('111111')
    expect(field().getAttribute('aria-invalid')).toBe('true')
    await waitFor(() => expect(document.activeElement).toBe(field()))
    expect([field().selectionStart, field().selectionEnd]).toEqual([0, 6])
    // new digits take the red away; the words stay until the next try
    type('222222')
    expect(field().getAttribute('aria-invalid')).toBeNull()
    await click(approveButton())
    expect(screen.getByRole('alert').textContent).toMatch(/1 try left/)
    expect(onEnded).not.toHaveBeenCalled()
    type('333333')
    await click(approveButton())
    expect(settle).toHaveBeenCalledWith('MediaBrowser Token="t"', 'r1', 'notme')
    expect(onEnded).toHaveBeenCalledWith('notme', null)
  })

  it('does not count a server that did not answer as a wrong code', async () => {
    authorize.mockRejectedValue(new Error('Network Error'))
    const onEnded = vi.fn()
    render(<QcRequestCard request={request()} onEnded={onEnded} onExpired={vi.fn()} />)
    for (let i = 0; i < 3; i++) {
      type('111111')
      await click(approveButton())
    }
    expect(screen.getByRole('alert').textContent).toBe("Couldn't reach the server. Try again.")
    expect(onEnded).not.toHaveBeenCalled()
  })

  it('Not me tells our server and passes on a pause', async () => {
    settle.mockResolvedValue({ pausedUntil: 123 })
    const onEnded = vi.fn()
    render(<QcRequestCard request={request()} onEnded={onEnded} onExpired={vi.fn()} />)
    await click(screen.getByRole('button', { name: 'Not me' }))
    expect(settle).toHaveBeenCalledWith('MediaBrowser Token="t"', 'r1', 'notme')
    expect(onEnded).toHaveBeenCalledWith('notme', 123)
    expect(authorize).not.toHaveBeenCalled()
  })

  it('counts down and leaves at expiry', async () => {
    vi.useFakeTimers()
    const onExpired = vi.fn()
    render(<QcRequestCard request={request({ expiresAt: Date.now() + 2000 })} onEnded={vi.fn()} onExpired={onExpired} />)
    expect(screen.getByText('Ends in 0:02')).toBeTruthy()
    await act(async () => {
      vi.advanceTimersByTime(2100)
    })
    expect(onExpired).toHaveBeenCalled()
  })
})

describe('the card\'s words', () => {
  it('names the device only from the closed list', async () => {
    const { default: i18n } = await import('i18next')
    const t = i18n.t.bind(i18n)
    expect(qcDeviceLabel(t, { browser: 'safari', system: 'ios' })).toBe('Safari on an iPhone or iPad')
    expect(qcDeviceLabel(t, { browser: 'chrome', system: 'tv' })).toBe('Chrome on a TV')
    expect(qcDeviceLabel(t, { browser: 'firefox', system: 'other' })).toBe('Firefox')
    expect(qcDeviceLabel(t, { browser: 'other', system: 'android' })).toBe('A web browser on Android')
    expect(qcDeviceLabel(t, { browser: 'other', system: 'other' })).toBe('An unknown device')
  })

  it('says "now", then minutes; counts down in m:ss', () => {
    const t0 = Date.UTC(2026, 11, 8, 12)
    expect(qcAskedAgo(t0, t0 + 10_000, 'en')).toBe('now')
    expect(qcAskedAgo(t0, t0 + 3 * 60_000, 'en')).toBe('3 minutes ago')
    expect(qcAskedAgo(t0, t0 + 60_000, 'he')).toMatch(/דקה/)
    expect(qcTimeLeft(t0 + 9 * 60_000 + 5000, t0)).toBe('9:05')
    expect(qcTimeLeft(t0, t0 + 5000)).toBe('0:00')
  })
})
