// The last step of an approved sign-up or reset: claim the one-time password, sign in with it, set the person's own password in Jellyfin, and only then tell our server it is done.
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import { loginWithPassword, type CurrentSession, type SavedServer } from '../session'
import type { SignupApi } from './types'

export interface FinishOptions {
  api: Pick<SignupApi, 'claim' | 'done'>
  server: SavedServer
  ticket: string
  /** The person's new password; may be empty (owner, 2026-12-08: any length, after a warning). */
  password: string
  /** Signs in (default: the app's own sign-in, which stores the session). Tests pass a fake. */
  signIn?: (server: SavedServer, username: string, password: string) => Promise<Pick<CurrentSession, 'api' | 'user'>>
  /** Sets the password with the session's token (default: Jellyfin's POST /Users/Password). */
  setPassword?: (session: Pick<CurrentSession, 'api' | 'user'>, current: string, next: string) => Promise<void>
}

/**
 * Jellyfin checks the one-time password as the current one and then signs the account out everywhere else
 * (UserController.cs:296-313). `done` comes last, after Jellyfin accepted the new password (security review 1,
 * requirement 2): until then the claim can be repeated, so a closed tab half-way is harmless.
 */
export async function finishWithPassword(o: FinishOptions): Promise<{ username: string }> {
  const { username, oneTimePassword } = await o.api.claim(o.ticket)
  const session = await (o.signIn ?? loginWithPassword)(o.server, username, oneTimePassword)
  await (o.setPassword ?? setOwnPassword)(session, oneTimePassword, o.password)
  await o.api.done(o.ticket)
  return { username }
}

async function setOwnPassword(session: Pick<CurrentSession, 'api' | 'user'>, current: string, next: string) {
  await getUserApi(session.api).updateUserPassword({ userId: session.user.id, updateUserPassword: { CurrentPw: current, NewPw: next } })
}
