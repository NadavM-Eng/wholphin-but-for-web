// HTTP client for "Someone wants to sign in as you" (/wh-api/qc on our own server): the new device's announcement, the signed-in page's poll and answer, the owner's list; every answer checked against the closed shapes.
import { getAppConfig } from '../config'
import {
  QC_DROP_REASONS,
  QC_QR_WHY,
  type QcQrWhy,
  type QcQrCheck,
  type QcQrIssue,
  qcDeviceOf,
  type QcActivityEntry,
  type QcAnnounceBody,
  type QcPendingAnswer,
  type QcPendingRequest,
  type QcSettled,
  type QcSettleHow,
} from './types'

/** Same origin, so the app's connect-src 'self' covers it and no CORS is involved. */
export const QC_BASE = '/wh-api/qc'

export class QcHttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'QcHttpError'
    this.status = status
  }
}

/** Our server passes Quick Connect requests on (QC_POPUP_ENABLED). */
export const qcPopupAvailable = () => getAppConfig().qcPopup === true

async function request(path: string, init: { method: 'GET' | 'POST'; authorization?: string; body?: unknown; signal?: AbortSignal }): Promise<unknown> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (init.body !== undefined) headers['Content-Type'] = 'application/json'
  if (init.authorization) headers.Authorization = init.authorization
  const res = await fetch(QC_BASE + path, {
    method: init.method,
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    // the server uses no cookies; other services' cookies on this host name stay out of it
    credentials: 'omit',
    cache: 'no-store',
    signal: init.signal,
  })
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    // a missing route can come back as index.html: not an answer of this API
    throw new QcHttpError(res.status, `Not an answer of the Quick Connect API (HTTP ${res.status})`)
  }
  if (!res.ok) throw new QcHttpError(res.status, `HTTP ${res.status}`)
  return data
}

/**
 * On the new device, once Jellyfin gave it a code: tells our server whom it is for, and nothing else (no code, no
 * device name: security review 4, Q1 and Q3). The id when a circle was pressed, else the name as typed (Q4). The
 * answer is always the same and says nothing, so failures are ignored.
 */
export async function announceQuickConnect(target: QcAnnounceBody): Promise<void> {
  if (!qcPopupAvailable()) return
  try {
    await request('/announce', { method: 'POST', body: target })
  } catch {
    // nothing to tell: the Quick Connect code on screen works either way
  }
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

function pendingOf(raw: unknown): QcPendingRequest | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const askedAt = num(o.askedAt)
  const expiresAt = num(o.expiresAt)
  if (typeof o.id !== 'string' || !o.id || askedAt == null || expiresAt == null) return null
  return { id: o.id, device: qcDeviceOf(o.device), askedAt, expiresAt, home: o.home === true }
}

function settledOf(raw: unknown): QcSettled | null {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const at = num(o.at)
  if (typeof o.id !== 'string' || at == null || (o.how !== 'approved' && o.how !== 'notme')) return null
  return { id: o.id, how: o.how, at }
}

/** The signed-in page asks what waits for its person, with its own Jellyfin authorization header. */
export async function fetchQcPending(authorization: string, signal?: AbortSignal): Promise<QcPendingAnswer> {
  const o = ((await request('/pending', { method: 'GET', authorization, signal })) ?? {}) as Record<string, unknown>
  const list = <T,>(v: unknown, f: (x: unknown) => T | null) => (Array.isArray(v) ? v.map(f).filter((x): x is T => x !== null) : [])
  return {
    requests: list(o.requests, pendingOf),
    settled: list(o.settled, settledOf),
    pausedUntil: num(o.pausedUntil),
    ...(o.off === 'admin' ? { off: 'admin' as const } : {}),
  }
}

/** Approved (after Jellyfin's Authorize said yes, from this page) or Not me. */
export async function settleQcRequest(authorization: string, id: string, how: QcSettleHow): Promise<{ pausedUntil: number | null }> {
  const o = ((await request(`/pending/${encodeURIComponent(id)}`, { method: 'POST', authorization, body: { how } })) ?? {}) as Record<string, unknown>
  return { pausedUntil: num(o.pausedUntil) }
}

/** The owner's list for the admin panel: Not me answers and announcements dropped in silence, newest first. */
export async function fetchQcActivity(authorization: string, signal?: AbortSignal): Promise<QcActivityEntry[]> {
  const o = ((await request('/activity', { method: 'GET', authorization, signal })) ?? {}) as Record<string, unknown>
  if (!Array.isArray(o.entries)) return []
  return o.entries.flatMap((raw): QcActivityEntry[] => {
    const e = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const at = num(e.at)
    if (at == null || (e.what !== 'notme' && e.what !== 'dropped')) return []
    const p = (e.person && typeof e.person === 'object' ? e.person : {}) as Record<string, unknown>
    const why = (QC_DROP_REASONS as readonly unknown[]).includes(e.why) ? (e.why as QcActivityEntry['why']) : undefined
    return [
      {
        at,
        what: e.what,
        ...(why ? { why } : {}),
        person: { ...(typeof p.userId === 'string' ? { userId: p.userId } : {}), ...(typeof p.name === 'string' ? { name: p.name } : {}) },
        device: qcDeviceOf(e.device),
        home: e.home === true,
      },
    ]
  })
}

/**
 * On the device showing a Quick Connect QR: a short-lived number for its QR, or none (not at home, the feature off, our
 * server full). It never sends the code: the QR carries the code, our server only the number.
 */
export async function issueQrNonce(signal?: AbortSignal): Promise<QcQrIssue> {
  const o = ((await request('/qr', { method: 'POST', body: {}, signal })) ?? {}) as Record<string, unknown>
  const expiresAt = num(o.expiresAt)
  if (typeof o.nonce !== 'string' || !/^[\w-]{16,64}$/.test(o.nonce) || expiresAt == null) return { nonce: null }
  return { nonce: o.nonce, expiresAt, device: qcDeviceOf(o.device) }
}

/** On the phone that scanned it: whether one tap may sign that device in, and its label from our server. */
export async function checkQrNonce(authorization: string, nonce: string, signal?: AbortSignal): Promise<QcQrCheck> {
  const o = ((await request('/qr/check', { method: 'POST', authorization, body: { nonce }, signal })) ?? {}) as Record<string, unknown>
  if (o.oneTap === true) return { oneTap: true, device: qcDeviceOf(o.device) }
  return { oneTap: false, why: (QC_QR_WHY as readonly unknown[]).includes(o.why) ? (o.why as QcQrWhy) : 'away' }
}
