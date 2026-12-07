// The parent side's checks on what the sandboxed plugin frame sends (security review MEDIUM-2, LOW-1, LOW-2): each message is type-checked field by field and must carry this frame's session token; calls are limited in number and rate.
import { parseCall, type BridgeCall } from './settingsBridge'

export const HOST = 'wholphin-plugin-host'

export type UiAction = 'saved' | 'alert' | 'confirm' | 'pickFolder' | 'openLink'

export type HostMessage =
  | { kind: 'ready' }
  | { kind: 'call'; id: number; call: BridgeCall }
  | { kind: 'ui'; id: number; action: UiAction; title: string; message: string; href: string; path: string }
  | { kind: 'height'; height: number }
  | { kind: 'loaded'; page: string }
  | { kind: 'failed'; page: string; message: string }

const ACTIONS: readonly UiAction[] = ['saved', 'alert', 'confirm', 'pickFolder', 'openLink']
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const isId = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0

/**
 * The message as a HostMessage, or null: wrong marker, wrong token (every message but the first "ready" carries the
 * token the parent gave in "init"; a page the frame navigated to does not know it), or any field of the wrong type.
 */
export function parseHostMessage(data: unknown, token: string | null): HostMessage | null {
  if (typeof data !== 'object' || data === null) return null
  const m = data as Record<string, unknown>
  if (m.wh !== HOST || typeof m.kind !== 'string') return null
  if (m.kind === 'ready') return token == null ? { kind: 'ready' } : null
  if (token == null || m.token !== token) return null
  switch (m.kind) {
    case 'call': {
      const call = parseCall(m.call)
      return isId(m.id) && call ? { kind: 'call', id: m.id, call } : null
    }
    case 'ui':
      return isId(m.id) && typeof m.action === 'string' && (ACTIONS as readonly string[]).includes(m.action)
        ? { kind: 'ui', id: m.id, action: m.action as UiAction, title: text(m.title, 200), message: text(m.message, 1000), href: text(m.href, 2048), path: text(m.path, 1024) }
        : null
    case 'height':
      return typeof m.height === 'number' && Number.isFinite(m.height) ? { kind: 'height', height: Math.max(120, Math.min(4000, Math.ceil(m.height))) } : null
    case 'loaded':
      return { kind: 'loaded', page: text(m.page, 200) }
    case 'failed':
      return { kind: 'failed', page: text(m.page, 200), message: text(m.message, 500) }
    default:
      return null
  }
}

/** At most `inFlight` calls at once and `perSecond` started in any second. */
export function createLimiter(inFlight = 8, perSecond = 20, now: () => number = () => Date.now()) {
  let running = 0
  const starts: number[] = []
  return {
    /** True when the call may run (and counts it); call `done()` when it ends. */
    take(): boolean {
      const t = now()
      while (starts.length && t - starts[0]! >= 1000) starts.shift()
      if (running >= inFlight || starts.length >= perSecond) return false
      running++
      starts.push(t)
      return true
    },
    done() {
      running = Math.max(0, running - 1)
    },
  }
}

/** A random token for one frame's session. */
export function newToken(): string {
  const a = new Uint8Array(16)
  crypto.getRandomValues(a)
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('')
}
