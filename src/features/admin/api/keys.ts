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
