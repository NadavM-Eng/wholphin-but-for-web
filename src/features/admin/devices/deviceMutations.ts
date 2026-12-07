// Renaming and removing devices from the admin panel, each refreshing the device lists afterwards.
import { useApi } from '../../../api/session'
import { removeDevices, renameDevice } from '../api/activity'
import { adminKey } from '../api/keys'
import { useAdminMutation } from '../api/useAdminMutation'

export function useRenameDevice() {
  const api = useApi()
  return useAdminMutation<{ id: string; name: string }>({
    mutationFn: ({ id, name }) => renameDevice(api, id, name),
    invalidate: [adminKey('devices'), adminKey('users')],
  })
}

export function useRemoveDevices() {
  const api = useApi()
  return useAdminMutation<readonly string[]>({
    mutationFn: (ids) => removeDevices(api, ids),
    invalidate: [adminKey('devices'), adminKey('users')],
  })
}
