// "Add user" in a safe order: the account is made with a throwaway password nobody knows, its libraries are saved and read back, and only then does it get the password the owner typed; any failure on the way deletes it again.
import type { UserPolicy } from '@jellyfin/sdk/lib/generated-client/models'
import { normaliseId } from '../overview/statsModel'

/** The Jellyfin calls this needs, made with the owner's token (tests pass fakes). */
export interface NewUserCalls {
  create(name: string, password: string): Promise<string>
  getPolicy(userId: string): Promise<UserPolicy | null>
  setPolicy(userId: string, policy: UserPolicy): Promise<void>
  /** null leaves the account without a password (the dialog allows that, with its warning). */
  setPassword(userId: string, password: string | null): Promise<void>
  remove(userId: string): Promise<void>
}

export interface NewUser {
  name: string
  /** Empty: no password. */
  password: string
  allFolders: boolean
  folders: readonly string[]
  /** Wrong passwords before Jellyfin disables the account; -1 = never (the owner's default, O-95). */
  lockoutAfter?: number
}

export type CreateStep = 'create' | 'policy' | 'verify' | 'password'

/** Where adding stopped; `removed` says whether the half-made account was deleted again (false: it is still there). */
export class CreateUserError extends Error {
  readonly step: CreateStep
  readonly removed: boolean
  readonly userId: string | null
  readonly cause: unknown
  constructor(step: CreateStep, removed: boolean, userId: string | null, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause))
    this.name = 'CreateUserError'
    this.step = step
    this.removed = removed
    this.userId = userId
    this.cause = cause
  }
}

const sameIds = (a: readonly string[] | null | undefined, b: readonly string[]) => {
  const x = new Set((a ?? []).map((id) => normaliseId(id) ?? id))
  const y = new Set(b.map((id) => normaliseId(id) ?? id))
  return x.size === y.size && [...x].every((id) => y.has(id))
}

/** A password nobody knows, for the moments before the libraries are saved: 24 random bytes, base64url. */
function throwaway(): string {
  const b = new Uint8Array(24)
  globalThis.crypto.getRandomValues(b)
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Jellyfin gives a new account every library (EnableAllFolders true) until its policy is saved, and an account made
 * without a password can be signed in to with an empty one. So: create with a throwaway password; read the fresh
 * policy; save it with exactly the chosen libraries; read it back and compare; only then set the owner's password
 * (or none). If any step fails, the account is deleted. Returns the new user's id.
 */
export async function createUserSafely(calls: NewUserCalls, user: NewUser, makePassword: () => string = throwaway): Promise<string> {
  let id: string
  try {
    id = await calls.create(user.name, makePassword())
  } catch (e) {
    throw new CreateUserError('create', false, null, e)
  }
  const undo = async (step: CreateStep, e: unknown): Promise<never> => {
    let removed = true
    try {
      await calls.remove(id)
    } catch {
      removed = false
    }
    throw new CreateUserError(step, removed, id, e)
  }

  const folders = user.allFolders ? [] : [...user.folders]
  try {
    const base = await calls.getPolicy(id)
    if (!base) throw new Error('No policy')
    await calls.setPolicy(id, { ...base, EnableAllFolders: user.allFolders, EnabledFolders: folders, LoginAttemptsBeforeLockout: user.lockoutAfter ?? -1 })
  } catch (e) {
    return undo('policy', e)
  }
  try {
    const saved = await calls.getPolicy(id)
    if (!saved || !!saved.EnableAllFolders !== user.allFolders || (!user.allFolders && !sameIds(saved.EnabledFolders, folders))) {
      throw new Error('The saved libraries differ from the chosen ones')
    }
  } catch (e) {
    return undo('verify', e)
  }
  try {
    await calls.setPassword(id, user.password || null)
  } catch (e) {
    return undo('password', e)
  }
  return id
}
