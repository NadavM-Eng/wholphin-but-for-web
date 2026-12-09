// Query keys of the admin panel: every key is `qk('admin', area, ...)`, so signing out or switching user never shows another user's data.
import { qk, type QueryKeyPart } from '../../../api/queryKeys'

/** `[serverId, userId, 'admin', area, ...parts]`. */
export function adminKey(area: string, ...parts: QueryKeyPart[]): readonly unknown[] {
  return qk('admin', area, ...parts)
}

/** Every admin key of one area, for broad invalidation. */
export const adminArea = (area: string) => adminKey(area)

export const adminKeys = {
  systemInfo: () => adminKey('system', 'info'),
  storage: () => adminKey('system', 'storage'),
  sessions: () => adminKey('sessions'),
  tasks: () => adminKey('tasks'),
  activityArea: () => adminKey('activity'),
  activity: (params: { startIndex: number; limit: number; hasUserId?: boolean | null }) =>
    adminKey('activity', 'page', params),
  plugins: () => adminKey('plugins', 'installed'),
  /** Written by the socket only: `{ [itemId]: percent }` of running library refreshes. */
  refreshProgress: () => adminKey('live', 'refreshProgress'),
  /** Written by the socket only: `{ [packageGuid]: { state, name, version } }` of package installs. */
  packageInstalls: () => adminKey('live', 'packageInstalls'),
} as const

/**
 * Keys of other admin pages that a socket message tells may have changed (they must match the keys those pages use:
 * `usersKeys`, `devicesKey`, `libraryKeys`, `maintenanceKeys`, the Overview's stats). A prefix covers every key under it.
 */
export const liveTargets = {
  /** A sign-in, sign-out, new or deleted account, password change (the activity log) or a pushed user. */
  people: () => [adminKey('users', 'list'), adminKey('users', 'one'), adminKey('users', 'devices'), adminKey('devices'), adminKey('stats', 'users')],
  /** Devices: a session came or went. */
  devices: () => [adminKey('devices'), adminKey('users', 'devices')],
  /** A user pushed by the server (only the signed-in admin's own account; others come through the activity log). */
  users: () => [adminKey('users', 'list'), adminKey('users', 'one')],
  /** Library contents or structure. */
  libraries: () => [adminKey('libraries', 'folders'), adminKey('libraries', 'counts'), adminKey('libraries', 'per-library'), adminKey('stats', 'libraries')],
  /** What a finished scheduled task may have changed besides the task list (scans, backups, clean-ups). */
  afterTask: () => [...liveTargets.libraries(), adminKey('backups'), adminKey('system', 'storage')],
  /** Live TV recordings and timers. */
  liveTv: () => [adminKey('livetv')],
} as const
