// Renaming and removing devices from the admin panel, each refreshing the device lists afterwards, and the message after a removal (all removed, or "X of N removed").
import i18next from 'i18next'
import { isolate } from '../../../lib/bidi'
import { useApi } from '../../../api/session'
import { removeDevices, renameDevice, type RemoveDevicesResult } from '../api/activity'
import { adminKey } from '../api/keys'
import { describeAdminError, useAdminMutation } from '../api/useAdminMutation'
import { notice } from '../ui/notices'

export function useRenameDevice() {
  const api = useApi()
  return useAdminMutation<{ id: string; name: string }>({
    mutationFn: ({ id, name }) => renameDevice(api, id, name),
    invalidate: [adminKey('devices'), adminKey('users')],
  })
}

/** The list refreshes whatever happened (some may be gone even when others failed). */
export function useRemoveDevices() {
  const api = useApi()
  return useAdminMutation<readonly string[], RemoveDevicesResult>({
    mutationFn: (ids) => removeDevices(api, ids),
    invalidate: [adminKey('devices'), adminKey('users')],
  })
}

/**
 * Shows the outcome of a removal: `done` when every device went, else "X of N removed" with the server's reason, as an
 * error. Returns whether all went.
 */
export function reportRemoval(result: RemoveDevicesResult, done: string): boolean {
  if (result.removed === result.total) {
    notice(done)
    return true
  }
  const line = i18next.t('web_admin_devices_removed_partial', { p1: result.removed, p2: result.total })
  notice(result.firstError ? `${line} ${describeAdminError(result.firstError)}` : line, { kind: 'error' })
  return false
}

/**
 * The body of "Remove <device>?": removing a device signs out every sign-in of it, so when several people use it the
 * text names them all.
 */
export function removeDeviceBody(name: string, people: readonly string[], lang: string): string {
  if (people.length > 1) {
    const list = new Intl.ListFormat(lang, { style: 'long', type: 'conjunction' }).format(people.map(isolate))
    return i18next.t('web_admin_devices_remove_body_shared', { p1: isolate(name), p2: list, count: people.length })
  }
  if (people.length === 1) return i18next.t('web_admin_devices_remove_body_person', { p1: isolate(name), p2: isolate(people[0] ?? '') })
  return i18next.t('web_admin_devices_remove_body', { p1: isolate(name) })
}
