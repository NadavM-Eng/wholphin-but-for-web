// The account or password request this browser is waiting on: its secret ticket and what was asked, kept in localStorage until the request is finished; and taking a ticket out of a set-up link's address.
import type { RequestKind } from '../../api/signup'

const KEY = 'wholphin.signup.v1'

/** One request per browser: the person who asked here. */
export interface StoredRequest {
  /** The secret ticket: only its hash is on the server. Deleted when the request is finished, withdrawn or dropped. */
  ticket: string
  kind: RequestKind
  /** The name the person asked with (the owner may change it at approval); empty when the ticket came from a link. */
  askedName: string
  /** The language chosen on the form, written as the person's own setting when they finish. */
  language: string | null
  /** When it was sent, epoch milliseconds; null when the ticket came from a link. */
  sentAt: number | null
}

function isStored(v: unknown): v is StoredRequest {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return typeof o.ticket === 'string' && o.ticket.length >= 16 && (o.kind === 'signup' || o.kind === 'reset') && typeof o.askedName === 'string'
}

export function readStoredRequest(): StoredRequest | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (!isStored(raw)) return null
    return { ...raw, language: typeof raw.language === 'string' ? raw.language : null, sentAt: typeof raw.sentAt === 'number' ? raw.sentAt : null }
  } catch {
    return null
  }
}

export function storeRequest(r: StoredRequest) {
  try {
    localStorage.setItem(KEY, JSON.stringify(r))
  } catch {
    // private mode without storage: the request still exists on the server; this page just cannot come back to it
  }
}

export function clearStoredRequest() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // nothing to clear
  }
}

/**
 * A set-up link carries its ticket in the address's #fragment (`/signup/finish#t=…`), which browsers never send to
 * servers. It is taken out of the address bar at once, before anything else runs (security review 1, requirement 1),
 * so it is not kept in the history, a bookmark or a screenshot. Answers the ticket, or null.
 */
export function takeTicketFromAddress(loc: Pick<Location, 'hash' | 'pathname' | 'search'> = location, hist: Pick<History, 'replaceState' | 'state'> = history): string | null {
  const m = /(?:^#|&)t=([\w-]{16,128})(?:&|$)/.exec(loc.hash)
  if (!m) return null
  hist.replaceState(hist.state, '', `${loc.pathname}${loc.search}`)
  return m[1]
}
