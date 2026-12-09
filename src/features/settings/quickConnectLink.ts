// The Quick Connect QR link: the Quick Connect page, plus (at home, with one-tap sign-in on) a short-lived number from our server and the code; taken out of the address at start-up, before anything can log it.

/** What a one-tap QR link carries: our server's short-lived number for the device showing it, and its code. */
export type QuickConnectTap = { nonce: string; code: string }

/**
 * What the phone learns from a scanned QR: a one-tap link, or "the screen was not at home" (our server gave it no
 * number), so the phone can say why the code is typed (owner). The marker carries nothing else.
 */
export type QuickConnectScan = ({ kind: 'tap' } & QuickConnectTap) | { kind: 'screen_away' }

/** The plain link: the page address only; the code is then typed from the device in front of the person (Q11). */
export function quickConnectPageUrl(base: string): string {
  return `${base.replace(/\/+$/, '')}/quick-connect`
}

/**
 * The one-tap link (docs/spec/auth/qr-one-tap-plan.md): our server's number, which it gives only to a device at home
 * and which works once for 60 s, and the code, which our server never sees. The phone gets one tap only when our server
 * says both are at home; otherwise the code is typed.
 */
export function quickConnectTapUrl(base: string, nonce: string, code: string): string {
  return `${quickConnectPageUrl(base)}#${new URLSearchParams({ qr: nonce, code }).toString()}`
}

/** The QR of a screen our server did not count as home: the page, and only the words "not at home" for the phone. */
export function quickConnectAwayUrl(base: string): string {
  return `${quickConnectPageUrl(base)}#qr=away`
}

let taken: QuickConnectScan | null = null

/**
 * At start-up, before the router or the client log sees the address (security review 8, T3): a one-tap link's
 * number and code move out of the address into memory, and the address becomes the plain page. Anything else in the
 * fragment of /quick-connect is dropped unread.
 */
export function captureQuickConnectTap(): void {
  if (typeof window === 'undefined' || !window.location.pathname.endsWith('/quick-connect') || !window.location.hash) return
  const params = new URLSearchParams(window.location.hash.slice(1))
  const nonce = params.get('qr') ?? ''
  const code = (params.get('code') ?? '').trim()
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  if (nonce === 'away') taken = { kind: 'screen_away' }
  else taken = /^[\w-]{16,64}$/.test(nonce) && /^\d{6}$/.test(code) ? { kind: 'tap', nonce, code } : null
}

/** The captured link (the page reads it when it opens, then forgets it). */
export function capturedQuickConnectTap(): QuickConnectScan | null {
  return taken
}

/** Once the page has it: a reload, Back or a later visit never offers it again. */
export function forgetQuickConnectTap(): void {
  taken = null
}
