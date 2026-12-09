// The Quick Connect QR link: the plain page, or the one-tap link with our server's number and the code; taken out of the address at start-up, before anything can log it.
import { afterEach, describe, expect, it } from 'vitest'
import { capturedQuickConnectTap, captureQuickConnectTap, forgetQuickConnectTap, quickConnectAwayUrl, quickConnectPageUrl, quickConnectTapUrl } from './quickConnectLink'

afterEach(() => {
  forgetQuickConnectTap()
  window.history.replaceState(null, '', '/')
})

describe('the Quick Connect QR link', () => {
  it('is the site address and /quick-connect, or that with the number and the code in the fragment', () => {
    expect(quickConnectPageUrl('https://watch.example/')).toBe('https://watch.example/quick-connect')
    expect(quickConnectTapUrl('https://watch.example', 'abcdefghij_klmnop-qrst', '482913')).toBe('https://watch.example/quick-connect#qr=abcdefghij_klmnop-qrst&code=482913')
  })

  it('leaves the address at start-up, before anything can log it, and is read until forgotten', () => {
    window.history.replaceState(null, '', '/quick-connect#qr=abcdefghij_klmnop-qrst&code=482913')
    captureQuickConnectTap()
    expect(window.location.href).toBe(`${window.location.origin}/quick-connect`)
    expect(capturedQuickConnectTap()).toEqual({ kind: 'tap', nonce: 'abcdefghij_klmnop-qrst', code: '482913' })
    forgetQuickConnectTap()
    expect(capturedQuickConnectTap()).toBeNull()
  })

  it('takes "the screen was not at home" from an away QR, and nothing else', () => {
    expect(quickConnectAwayUrl('https://watch.example')).toBe('https://watch.example/quick-connect#qr=away')
    window.history.replaceState(null, '', '/quick-connect#qr=away&code=482913')
    captureQuickConnectTap()
    expect(window.location.hash).toBe('')
    expect(capturedQuickConnectTap()).toEqual({ kind: 'screen_away' })
  })

  it('drops anything else in the fragment unread, and leaves other pages alone', () => {
    window.history.replaceState(null, '', '/quick-connect#code=482913&device=Kitchen%20TV')
    captureQuickConnectTap()
    expect(window.location.hash).toBe('')
    expect(capturedQuickConnectTap()).toBeNull()
    window.history.replaceState(null, '', '/item/1#qr=abcdefghij_klmnop-qrst&code=482913')
    captureQuickConnectTap()
    expect(window.location.hash).toBe('#qr=abcdefghij_klmnop-qrst&code=482913')
    expect(capturedQuickConnectTap()).toBeNull()
  })
})
