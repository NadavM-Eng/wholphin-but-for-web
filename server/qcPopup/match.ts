// The pop-up's small rules: the asking device's label from its User-Agent (closed list), the name key Jellyfin would match, and whether an address is private.

/** The label of the asking device, from the closed list (Q1); shared with the app, which shows the same words. */
export { deviceFromUserAgent } from '../../src/api/qcPopup/device.ts'

/**
 * The key a typed name is matched under (Q4): each code point upper-cased on its own, keeping any whose upper case is
 * longer than one character ("ß" stays "ß"), no NFC and no trimming. Jellyfin compares `ToUpperInvariant` against
 * NormalizedUsername (UserManager.cs:155-166); stricter can only mean no pop-up, never the wrong person.
 */
export function qcNameKey(name: string): string {
  let out = ''
  for (const ch of name) {
    const up = ch.toUpperCase()
    out += [...up].length === 1 ? up : ch
  }
  return out
}

function ipv4Parts(a: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a)
  if (!m) return null
  const p = m.slice(1).map(Number)
  return p.every((n) => n <= 255) ? p : null
}

/**
 * Private or local addresses only (Q5): 10/8, 172.16/12, 192.168/16, 127/8, fc00::/7, fe80::/10, ::1. Not 100.64/10:
 * that is carrier NAT and Tailscale, many strangers behind one address.
 */
export function isPrivateAddress(address: string | undefined | null): boolean {
  let a = (address ?? '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '')
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(a)
  if (mapped) a = mapped[1]
  const v4 = ipv4Parts(a)
  if (v4) {
    const [x, y] = v4
    return x === 10 || x === 127 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168)
  }
  if (!a.includes(':')) return false
  if (a === '::1') return true
  const head = a.split(':')[0]
  if (!/^[0-9a-f]{1,4}$/.test(head)) return false
  const first = parseInt(head.padStart(4, '0'), 16)
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80
}

/** "On your home network": both ends private, else nothing is said about the place. */
export const sameHome = (a: string | undefined, b: string | undefined) => isPrivateAddress(a) && isPrivateAddress(b)
