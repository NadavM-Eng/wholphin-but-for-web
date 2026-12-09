// Invented sign-up and reset requests in every state, plus settings, that seed the in-memory mock for building the admin panel and the sign-up screens.
import { blankRecord, defaultSignupSettings, type SignupRecord } from './engine.ts'
import type { SignupSettings } from './types.ts'

/** The mock's default administrator, and a second one for lease conflicts. */
export const FIXTURE_ADMIN = 'fx-admin-a'
export const FIXTURE_OTHER_ADMIN = 'fx-admin-b'

/** A stored request as the mock keeps it: in the mock the stored ticket is the ticket itself, and secrets are plain. */
export type SignupSeed = SignupRecord

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

/**
 * Tickets of the fixture requests, for opening the person's pages against the mock
 * (for example the finish page with `#t=fx-ticket-approved-0001`). At least 16 characters, as real tickets.
 */
export const FIXTURE_TICKETS = {
  pending: 'fx-ticket-pending-0001',
  approved: 'fx-ticket-approved-0001',
  approvedLinkExpired: 'fx-ticket-link-expired-01',
  done: 'fx-ticket-done-00000001',
  rejected: 'fx-ticket-rejected-00001',
  resetPending: 'fx-ticket-reset-pending-1',
  resetApproved: 'fx-ticket-reset-approved-1',
} as const

/** Closed, as a new server starts (owner, 2026-12-08); a Hebrew preset hint so the Approve dialog can show one. */
export function fixtureSettings(): SignupSettings {
  return { ...defaultSignupSettings(), presetsByLanguage: { he: ['hebrew'] } }
}

const seed = blankRecord

/** Requests in every state, timed relative to `now`. Names, notes, devices and addresses are made up. */
export function fixtureSeeds(now: number): SignupSeed[] {
  return [
    seed({ id: 'fx-pending-he', state: 'pending', createdAt: now - 2 * HOUR, username: 'Dana', language: 'he', note: 'אחותו של אבי, הוא אמר לי לבקש', email: 'dana@example.com', emailKey: 'dana@example.com', ticketKey: FIXTURE_TICKETS.pending }),
    seed({ id: 'fx-pending-en', state: 'pending', createdAt: now - DAY, username: 'movies4all', language: 'en', note: 'hi', ticketKey: 'fx-ticket-pending-en-01' }),
    seed({ id: 'fx-pending-old', state: 'pending', createdAt: now - 29 * DAY, username: 'Yossi K', language: 'he', note: 'השכן מהקומה השלישית', ticketKey: 'fx-ticket-pending-old-01' }),
    seed({ id: 'fx-approving-other', state: 'approving', createdAt: now - 5 * HOUR, username: 'Noa', language: 'he', note: 'Work friend of the family', email: 'noa@example.com', emailKey: 'noa@example.com', lease: { by: FIXTURE_OTHER_ADMIN, until: now + 90_000 }, ticketKey: 'fx-ticket-approving-001' }),
    seed({ id: 'fx-unfinished', state: 'unfinished', createdAt: now - 3 * HOUR, username: 'Itai', language: 'he', note: 'הבן של רונית', lease: { by: FIXTURE_OTHER_ADMIN, until: now - 10 * MIN }, jellyfinUserId: 'fx-jf-unfinished', ticketKey: 'fx-ticket-unfinished-01' }),
    seed({ id: 'fx-approved', state: 'approved', createdAt: now - 2 * DAY, username: 'Maria K', language: 'en', note: 'Colleague, asked at lunch', email: 'maria@example.com', emailKey: 'maria@example.com', jellyfinUserId: 'fx-jf-approved', decidedAt: now - DAY, decidedBy: FIXTURE_ADMIN, mailState: 'sent', oneTimeExpiresAt: now + 6 * DAY, oneTimePassword: 'fx-one-time-approved-0001', ticketKey: FIXTURE_TICKETS.approved }),
    seed({ id: 'fx-approved-mail-failed', state: 'approved', createdAt: now - 3 * DAY, username: 'Avi.R', language: 'he', note: 'אבי מהעבודה', email: 'avi@example.invalid', emailKey: 'avi@example.invalid', jellyfinUserId: 'fx-jf-mail-failed', presets: ['hebrew'], decidedAt: now - 2 * DAY, decidedBy: FIXTURE_ADMIN, mailState: 'failed', oneTimeExpiresAt: now + 5 * DAY, oneTimePassword: 'fx-one-time-mail-failed-01', ticketKey: 'fx-ticket-mail-failed-01' }),
    seed({ id: 'fx-approved-link-expired', state: 'approved', createdAt: now - 10 * DAY, username: 'Shir', language: 'he', note: 'בת דודה', jellyfinUserId: 'fx-jf-link-expired', presets: ['hebrew'], decidedAt: now - 8 * DAY, decidedBy: FIXTURE_OTHER_ADMIN, oneTimeExpiresAt: now - DAY, ticketKey: FIXTURE_TICKETS.approvedLinkExpired }),
    seed({ id: 'fx-done', state: 'done', createdAt: now - 6 * DAY, username: 'Ron', language: 'he', note: 'חבר מהצבא', jellyfinUserId: 'fx-jf-done', presets: ['hebrew'], decidedAt: now - 5 * DAY, decidedBy: FIXTURE_ADMIN, doneAt: now - 3 * DAY, closedAt: now - 3 * DAY, ticketKey: FIXTURE_TICKETS.done }),
    seed({ id: 'fx-rejected', state: 'rejected', createdAt: now - 4 * DAY, username: 'free-movies', language: 'en', note: 'give access pls', email: 'x@example.com', emailKey: 'x@example.com', decidedAt: now - 4 * DAY + HOUR, decidedBy: FIXTURE_ADMIN, closedAt: now - 4 * DAY + HOUR, ticketKey: FIXTURE_TICKETS.rejected }),
    seed({ id: 'fx-withdrawn', state: 'withdrawn', createdAt: now - 7 * DAY, username: '', language: 'en', note: '', closedAt: now - 7 * DAY + HOUR }),
    seed({ id: 'fx-expired', state: 'expired', createdAt: now - 32 * DAY, username: 'old.request', language: 'en', note: 'Friend of a friend', closedAt: now - 2 * DAY, ticketKey: 'fx-ticket-expired-0001' }),
    // "Forgot password?" requests: one name asked twice (openForName 2), one approved waiting, one unfinished.
    seed({ id: 'fx-reset-pending', kind: 'reset', state: 'pending', createdAt: now - 40 * MIN, username: 'Gil', language: 'he', note: 'הטלפון שלי 050-0000000, אפשר להתקשר אחרי שש', deviceId: 'fx-device-living-room-tv', deviceName: 'Edge on Windows', ticketKey: FIXTURE_TICKETS.resetPending }),
    seed({ id: 'fx-reset-pending-twice', kind: 'reset', state: 'pending', createdAt: now - 10 * MIN, username: 'gil', language: 'en', note: 'This is Gil, call me', deviceId: 'fx-device-unknown-phone', deviceName: 'Chrome on Android', ticketKey: 'fx-ticket-reset-twice-01' }),
    seed({ id: 'fx-reset-approved', kind: 'reset', state: 'approved', createdAt: now - DAY, username: 'Tamar', language: 'he', note: 'שכחתי שוב, סליחה', deviceId: 'fx-device-tamar-laptop', deviceName: 'Firefox on Windows', jellyfinUserId: 'fx-jf-reset-approved', decidedAt: now - 20 * HOUR, decidedBy: FIXTURE_ADMIN, oneTimeExpiresAt: now + 6 * DAY, oneTimePassword: 'fx-one-time-reset-approved', ticketKey: FIXTURE_TICKETS.resetApproved }),
    seed({ id: 'fx-reset-unfinished', kind: 'reset', state: 'unfinished', createdAt: now - 4 * HOUR, username: 'Eli', language: 'en', note: 'Eli from the third floor, WhatsApp me', deviceId: 'fx-device-eli-phone', deviceName: 'Safari on iPhone', lease: { by: FIXTURE_ADMIN, until: now - 30 * MIN }, jellyfinUserId: 'fx-jf-reset-unfinished', ticketKey: 'fx-ticket-reset-unfinished' }),
  ]
}
