// Whether this server's Jellyfin really locks an account after too many wrong passwords: 10.11 counts them but never saves the lock (UserManager.cs loads the user AsNoTracking, so SaveChangesAsync drops IsDisabled; fixed in 12.0 with dbContext.Update(user)).
import { useSystemInfo } from '../api/queries'

/** true from Jellyfin 12, false before, null while the version is unknown. */
export function lockoutEnforced(version: string | null | undefined): boolean | null {
  const major = Number(/^(\d+)\./.exec(version ?? '')?.[1])
  return Number.isFinite(major) ? major >= 12 : null
}

/** For the lockout fields' help: false when the limit would be counted but never applied on this server. */
export function useLockoutEnforced(): boolean | null {
  return lockoutEnforced(useSystemInfo().data?.Version)
}
