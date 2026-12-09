// The Quick Connect page: one tap only when our server says the scanned QR and this phone are at home (with our server's label for the device), the typed code otherwise, never for administrators; nothing else is read from the address (option E; security reviews 7 and 8).
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { QcQrCheck } from '../../api/qcPopup/types'
import { initI18n } from '../../i18n'
import QuickConnectPage from './QuickConnectPage'
import { captureQuickConnectTap, forgetQuickConnectTap } from './quickConnectLink'

const authorize = vi.fn()
const check = vi.fn<(auth: string, nonce: string) => Promise<QcQrCheck>>()
let admin = false
vi.mock('../../api/session', () => ({ getSession: () => ({ api: { authorizationHeader: 'MediaBrowser Token="t"' }, user: { id: 'u1' }, userDto: { Policy: { IsAdministrator: admin } } }) }))
vi.mock('../../api/qcPopup/client', () => ({ checkQrNonce: (auth: string, nonce: string) => check(auth, nonce) }))
vi.mock('../../app/backdrop', () => ({ clearBackdrop: () => undefined }))
vi.mock('./useQcRequests', () => ({ useQcPausedUntil: () => null }))
vi.mock('@jellyfin/sdk/lib/utils/api/authentication-api', () => ({
  getAuthenticationApi: () => ({ authorizeQuickConnect: (args: unknown) => authorize(args) }),
}))

beforeAll(async () => {
  await initI18n('en')
})
beforeEach(() => {
  admin = false
})
afterEach(() => {
  cleanup()
  authorize.mockReset()
  check.mockReset()
  forgetQuickConnectTap()
  window.history.replaceState(null, '', '/')
})

const seen: string[] = []
function Where() {
  const l = useLocation()
  useEffect(() => {
    seen.push(l.pathname + l.hash)
  }, [l])
  return null
}
const open = (entry = '/quick-connect') =>
  render(
    <MemoryRouter initialEntries={['/somewhere', entry]} initialIndex={1}>
      <Routes>
        <Route path="/" element={<Where />} />
        <Route path="/somewhere" element={<Where />} />
        <Route
          path="/quick-connect"
          element={
            <>
              <QuickConnectPage />
              <Where />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
/** A QR scanned: the address the phone opened, taken at start-up. */
const scanned = (nonce = 'abcdefghij_klmnop-qrst', code = '482913') => {
  window.history.replaceState(null, '', `/quick-connect#qr=${nonce}&code=${code}`)
  captureQuickConnectTap()
}

describe('the Quick Connect page', () => {
  it('fills in nothing from an address that is not a one-tap link: an empty field, none of its words, no approval', async () => {
    open('/quick-connect#code=482913&device=Kitchen%20TV')
    const field = screen.getByRole('textbox') as HTMLInputElement
    expect(field.value).toBe('')
    expect(document.body.textContent).not.toMatch(/482913|Kitchen/)
    await waitFor(() => expect(seen.at(-1)).toBe('/quick-connect'))
    expect(authorize).not.toHaveBeenCalled()
    expect(check).not.toHaveBeenCalled()
  })

  it("at home: asks once with our server's label and the code to compare; one tap approves for this session's user, says Done and leaves for Home", async () => {
    check.mockResolvedValue({ oneTap: true, device: { browser: 'samsung', system: 'android' } })
    authorize.mockResolvedValue({ data: true })
    scanned()
    open()
    await screen.findByText(/Sign in/)
    expect(check).toHaveBeenCalledWith('MediaBrowser Token="t"', 'abcdefghij_klmnop-qrst')
    expect(document.querySelector('[data-quick-connect-tap-device]')?.textContent).toBe('“Samsung Internet on Android”')
    expect(screen.getByText('On your home network')).toBeTruthy()
    expect(screen.getByTestId('quick-connect-tap-code').textContent).toBe('482913')
    expect(screen.getByText(/Nobody will ever ask you for it/)).toBeTruthy()
    expect(authorize).not.toHaveBeenCalled()
    await waitFor(() => expect((document.activeElement as HTMLElement | null)?.hasAttribute('data-quick-connect-tap-approve')).toBe(true))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    })
    expect(authorize).toHaveBeenCalledWith({ code: '482913', userId: 'u1' })
    expect(screen.getByRole('status').textContent).toMatch(/^Done: .*“Samsung Internet on Android”.* is signed in$/)
    // the approve screen is replaced, so Back does not return to it
    await waitFor(() => expect(seen.at(-1)).toBe('/'), { timeout: 3000 })
  })

  it('a typed code approved from the menu page: "Done: that device is signed in", then Home', async () => {
    authorize.mockResolvedValue({ data: true })
    open()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '654321' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    })
    expect(screen.getByRole('status').textContent).toBe('Done: that device is signed in')
    await waitFor(() => expect(seen.at(-1)).toBe('/'), { timeout: 3000 })
  })

  it('Not now stays here and says nothing was signed in, with the typed form', async () => {
    check.mockResolvedValue({ oneTap: true, device: { browser: 'chrome', system: 'tv' } })
    scanned('dddefghij_klmnop-qrstu')
    open()
    await screen.findByText(/Sign in/)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    })
    expect(screen.getByText('Got it. No device was signed in.')).toBeTruthy()
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('')
    expect(authorize).not.toHaveBeenCalled()
  })

  it('away from home: the typed form, its field empty, and why in plain words', async () => {
    check.mockResolvedValue({ oneTap: false, why: 'away' })
    scanned('bbcdefghij_klmnop-qrst')
    open()
    await screen.findByText("This phone isn't on the same home network as the screen, so type the code shown there.")
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('')
    expect(document.body.textContent).not.toMatch(/482913/)
  })

  it('after a scan without one tap: six boxes; a wrong code keeps the digits and says so; the right one says Done', async () => {
    check.mockResolvedValue({ oneTap: false, why: 'away' })
    authorize.mockRejectedValueOnce(Object.assign(new Error('404'), { response: { status: 404 } })).mockResolvedValueOnce({ data: true })
    scanned('fbcdefghij_klmnop-qrst')
    open()
    await screen.findByText('Type the code shown on that screen')
    const field = screen.getByRole('textbox') as HTMLInputElement
    expect(document.querySelectorAll('[data-qc-code-slot]')).toHaveLength(6)
    fireEvent.change(field, { target: { value: '111222' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    })
    expect(screen.getByRole('alert').textContent).toMatch(/That code didn't work/)
    expect(field.value).toBe('111222')
    fireEvent.change(field, { target: { value: '333444' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    })
    expect(authorize).toHaveBeenLastCalledWith({ code: '333444', userId: 'u1' })
    expect(screen.getByRole('status').textContent).toBe('Done: that device is signed in')
  })

  it('a number too old or already used says so', async () => {
    check.mockResolvedValue({ oneTap: false, why: 'stale' })
    scanned('ebcdefghij_klmnop-qrst')
    open()
    await screen.findByText('This QR code is too old or was already used, so type the code shown on the screen.')
  })

  it('a QR from a screen that is not at home says so at once, without asking', async () => {
    window.history.replaceState(null, '', '/quick-connect#qr=away')
    captureQuickConnectTap()
    open()
    await screen.findByText("That screen isn't on your home network, so type the code shown there.")
    expect(check).not.toHaveBeenCalled()
  })

  it('an administrator never gets one tap, is told why, and the number is not even checked', async () => {
    admin = true
    scanned('cbcdefghij_klmnop-qrst')
    open()
    await screen.findByText('Administrator accounts always type the code shown on the screen.')
    expect(check).not.toHaveBeenCalled()
  })

  it('a code Jellyfin refuses falls back to typing, with the plain line', async () => {
    check.mockResolvedValue({ oneTap: true, device: { browser: 'chrome', system: 'tv' } })
    authorize.mockRejectedValue(Object.assign(new Error('404'), { response: { status: 404 } }))
    scanned('zyxwvutsrqponmlkjihgfe', '111222')
    open()
    await screen.findByText(/Sign in/)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    })
    expect(screen.getByText(/That code didn't work/)).toBeTruthy()
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('')
  })
})
