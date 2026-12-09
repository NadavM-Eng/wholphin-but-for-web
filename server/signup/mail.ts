// Outgoing mail for sign-up decisions: the interface the engine calls, and the one implementation for now, which sends nothing (owner, 2026-12-08: no mail yet).
import type { SignupRecord } from '../../src/api/signup/engine.ts'
import type { MailState } from '../../src/api/signup/types.ts'

export interface Mailer {
  /** True when outgoing mail is set up (SMTP keys, a later item). */
  configured(): boolean
  /** Sends or queues the decision for `record`; answers the mail state to store. Called only when `configured()`. */
  send(record: SignupRecord, what: 'approved' | 'rejected'): MailState
}

/** No mail server: rows say `canNotify: false`, and nothing ever leaves this server. */
export const noMail: Mailer = {
  configured: () => false,
  send: () => 'none',
}
