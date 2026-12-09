// Shapes of the "Someone wants to sign in as you" API (/wh-api/qc on our own server), shared by the server and the app: a closed device label, pending requests, how they ended, the owner's activity list.

/** Security review 4, Q1: the asking device is named only from this closed list, never in its own words. */
export const QC_BROWSERS = ['chrome', 'edge', 'firefox', 'safari', 'samsung', 'opera', 'other'] as const
export type QcBrowser = (typeof QC_BROWSERS)[number]
export const QC_SYSTEMS = ['windows', 'macos', 'linux', 'android', 'ios', 'chromeos', 'tv', 'other'] as const
export type QcSystem = (typeof QC_SYSTEMS)[number]

export interface QcDevice {
  browser: QcBrowser
  system: QcSystem
}

/** A Quick Connect code lives 10 minutes (Jellyfin QuickConnectManager); the request on our server as long. */
export const QC_REQUEST_TTL_MS = 10 * 60_000

/**
 * What a new device tells our server when it starts Quick Connect for a person: who, and nothing else (no code, no
 * device name: Q1, Q3). The id when a circle was pressed (Q4), else the name as typed.
 */
export type QcAnnounceBody = { userId: string } | { name: string }

export interface QcPendingRequest {
  id: string
  device: QcDevice
  askedAt: number
  expiresAt: number
  /** Both this page and the asking device reach our server from a private address (Q5); false says nothing. */
  home: boolean
}

export const QC_SETTLE_HOWS = ['approved', 'notme'] as const
export type QcSettleHow = (typeof QC_SETTLE_HOWS)[number]

/** A request another page of this person ended in the last minute: "Approved on another device" and its Not me twin. */
export interface QcSettled {
  id: string
  how: QcSettleHow
  at: number
}

export interface QcPendingAnswer {
  requests: QcPendingRequest[]
  settled: QcSettled[]
  /** After two Not me answers in a day the person's pop-ups pause for a day (Q10): until when. */
  pausedUntil: number | null
  /** Administrators never get pop-ups (Q2): the page stops asking. */
  off?: 'admin'
}

/** Why an announcement for a person went nowhere (the owner sees these; the asking device never learns). */
export const QC_DROP_REASONS = ['busy', 'person_limit', 'cooldown', 'paused', 'full'] as const
export type QcDropReason = (typeof QC_DROP_REASONS)[number]

/** One line of the owner's list (memory only, never the address): Not me answers and announcements dropped in silence. */
export interface QcActivityEntry {
  at: number
  what: 'notme' | 'dropped'
  why?: QcDropReason
  /** The person as the asking device named them: an id from a circle, or a typed name. */
  person: { userId?: string; name?: string }
  device: QcDevice
  /** The asking device reached our server from a private address (Q5). */
  home: boolean
}

export const isQcBrowser = (v: unknown): v is QcBrowser => typeof v === 'string' && (QC_BROWSERS as readonly string[]).includes(v)
export const isQcSystem = (v: unknown): v is QcSystem => typeof v === 'string' && (QC_SYSTEMS as readonly string[]).includes(v)

/** Anything outside the closed lists becomes "other": no text from the server is ever shown as it came. */
export function qcDeviceOf(raw: unknown): QcDevice {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { browser: isQcBrowser(o.browser) ? o.browser : 'other', system: isQcSystem(o.system) ? o.system : 'other' }
}

/**
 * One-tap QR sign-in (docs/spec/auth/qr-one-tap-plan.md): what the device showing a QR gets from our server. No number
 * when it is not at home (or the feature is off): the QR then points at the plain Quick Connect page.
 */
export type QcQrIssue = { nonce: null } | { nonce: string; expiresAt: number; device: QcDevice }

/**
 * Why a scanned QR gets no one tap, in this order (security review 8, Q1 of the home diagnosis): an administrator's
 * account; a number that is unknown, ran out or was used; the phone (or, rarely, the screen) not at home.
 */
export const QC_QR_WHY = ['admin', 'stale', 'away'] as const
export type QcQrWhy = (typeof QC_QR_WHY)[number]

/** What a signed-in phone that scanned the QR learns: one tap allowed (with the device's label), or why not. */
export type QcQrCheck = { oneTap: false; why: QcQrWhy } | { oneTap: true; device: QcDevice }
