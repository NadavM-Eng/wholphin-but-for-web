// Fixed-window request limits kept in memory only (no address is ever written to disk): per address, per administrator, and for everyone together.
export interface LimitRule {
  limit: number
  windowMs: number
}

export interface RateLimiter {
  /** Counts one request for `key` against every rule; answers how long to wait when any rule is full. */
  hit(key: string): { ok: true } | { ok: false; retryAfterS: number }
  /** Like hit, without counting: for a ceiling that only accepted requests use up. */
  blocked(key: string): { ok: true } | { ok: false; retryAfterS: number }
}

/**
 * The key a client address is limited under: an IPv4 address as it is (an IPv4-mapped IPv6 address as its IPv4);
 * an IPv6 address by its /64, which is what one home line gets (security review F4: otherwise endless addresses).
 */
export function limitKey(address: string): string {
  const a = address.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '')
  if (!a.includes(':')) return a
  const mapped = /^(?:0{0,4}:){1,5}ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(a) ?? /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(a)
  if (mapped) return mapped[1]
  // expand "::" and keep the first four groups
  const double = a.includes('::')
  const [head, tail = ''] = a.split('::')
  const h = head ? head.split(':') : []
  const t = double && tail ? tail.split(':') : []
  const groups = double ? [...h, ...Array<string>(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return a
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`
}

const MAX_KEYS = 10_000

export function createRateLimiter(rules: readonly LimitRule[], now: () => number = Date.now): RateLimiter {
  const windows = rules.map(() => new Map<string, { start: number; count: number }>())
  /** How long `key` must wait under any full rule (0 = free), and the windows it would count in. */
  function look(key: string, t: number) {
    let wait = 0
    const slots = rules.map((rule, i) => {
      const m = windows[i]
      let w = m.get(key)
      if (!w || w.start + rule.windowMs <= t) {
        if (m.size >= MAX_KEYS) for (const [k, v] of m) if (v.start + rule.windowMs <= t) m.delete(k)
        w = { start: t, count: 0 }
        m.set(key, w)
      }
      if (w.count >= rule.limit) wait = Math.max(wait, w.start + rule.windowMs - t)
      return w
    })
    return { wait, slots }
  }
  return {
    blocked(key) {
      const { wait } = look(key, now())
      return wait > 0 ? { ok: false, retryAfterS: Math.max(1, Math.ceil(wait / 1000)) } : { ok: true }
    },
    hit(key) {
      const { wait, slots } = look(key, now())
      if (wait > 0) return { ok: false, retryAfterS: Math.max(1, Math.ceil(wait / 1000)) }
      for (const w of slots) w.count += 1
      return { ok: true }
    },
  }
}
