// The QR beside a Quick Connect code: the plain Quick Connect page, or at home a fresh number from our server every 30 s with the code and this device's label to match (owner; option E; security reviews 7 and 8).
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { setAppConfig } from '../../api/config'
import { QcHttpError } from '../../api/qcPopup/client'
import type { QcQrIssue } from '../../api/qcPopup/types'
import { initI18n } from '../../i18n'
import { QuickConnectQr } from './QuickConnectQr'

const issue = vi.fn<() => Promise<QcQrIssue>>()
vi.mock('../../api/qcPopup/client', async (orig) => ({
  ...(await orig<typeof import('../../api/qcPopup/client')>()),
  issueQrNonce: () => issue(),
}))

beforeAll(async () => {
  await initI18n('en')
})
afterEach(() => {
  cleanup()
  setAppConfig({})
  issue.mockReset()
  vi.useRealTimers()
})

const urlOf = (container: HTMLElement) => container.querySelector('[data-quick-connect-qr]')?.getAttribute('data-quick-connect-qr') ?? ''
const TV = { browser: 'chrome', system: 'tv' } as const
const flush = () => act(async () => {})

describe('the Quick Connect QR', () => {
  it("without one-tap sign-in on the server (no route): the site's Quick Connect page and nothing more, asked once", async () => {
    vi.useFakeTimers()
    setAppConfig({ publicUrl: 'https://watch.example' })
    issue.mockRejectedValue(new QcHttpError(404, 'HTTP 404'))
    const { container } = render(<QuickConnectQr code="482913" />)
    await flush()
    expect(urlOf(container)).toBe('https://watch.example/quick-connect')
    expect(screen.getByRole('img', { name: 'QR code that opens Quick Connect on a phone' })).toBeTruthy()
    expect(screen.getByText("Or scan this with a phone where you're already signed in, then type this code there.")).toBeTruthy()
    await act(async () => {
      vi.advanceTimersByTime(120_000)
    })
    expect(issue).toHaveBeenCalledTimes(1)
  })

  it("asks our server even when config.json (read when the page opened) did not say one-tap is on, and falls back to this page's address", async () => {
    issue.mockResolvedValue({ nonce: 'n'.repeat(22), expiresAt: Date.now() + 60_000, device: TV })
    const { container } = render(<QuickConnectQr code="123456" />)
    await flush()
    expect(urlOf(container)).toBe(`${window.location.origin}/quick-connect#qr=${'n'.repeat(22)}&code=123456`)
  })

  it("at home: our server's number and the code, a new number every 30 s, and how this device shows on the phone", async () => {
    vi.useFakeTimers()
    setAppConfig({ publicUrl: 'https://watch.example', qcQr: true })
    issue.mockResolvedValueOnce({ nonce: 'n'.repeat(22), expiresAt: Date.now() + 60_000, device: TV })
    const { container } = render(<QuickConnectQr code="482913" />)
    await flush()
    expect(urlOf(container)).toBe(`https://watch.example/quick-connect#qr=${'n'.repeat(22)}&code=482913`)
    expect(screen.getByText(/At home, one tap signs this device in/)).toBeTruthy()
    expect(container.querySelector('[data-quick-connect-qr-device]')?.textContent).toBe('This device shows as: “Chrome on a TV”')
    issue.mockResolvedValueOnce({ nonce: 'm'.repeat(22), expiresAt: Date.now() + 60_000, device: TV })
    await act(async () => {
      vi.advanceTimersByTime(30_000)
    })
    expect(urlOf(container)).toContain(`#qr=${'m'.repeat(22)}&code=482913`)
    expect(issue).toHaveBeenCalledTimes(2)
  })

  it('away from home: the page with only "not at home" for the phone, and it stops asking for this code', async () => {
    vi.useFakeTimers()
    setAppConfig({ publicUrl: 'https://watch.example', qcQr: true })
    issue.mockResolvedValue({ nonce: null })
    const { container } = render(<QuickConnectQr code="482913" />)
    await flush()
    expect(urlOf(container)).toBe('https://watch.example/quick-connect#qr=away')
    await act(async () => {
      vi.advanceTimersByTime(120_000)
    })
    expect(issue).toHaveBeenCalledTimes(1)
  })

  it('draws real modules, dark on white', () => {
    issue.mockResolvedValue({ nonce: null })
    const { container } = render(<QuickConnectQr code="482913" />)
    const path = container.querySelector('svg path')
    expect(path?.getAttribute('fill')).toBe('#000')
    expect((path?.getAttribute('d') ?? '').length).toBeGreaterThan(100)
    expect(container.querySelector('svg rect')?.getAttribute('fill')).toBe('#fff')
  })
})
