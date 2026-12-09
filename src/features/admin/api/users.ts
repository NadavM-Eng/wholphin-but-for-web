// Reads and writes of the Users subject: the user list, one user, their devices, the rating and provider lists, and the actions (create, rename, policy, password, picture, delete).
import type { BaseItemDto, DeviceInfoDto, NameIdPair, ParentalRating, UserDto, UserPolicy } from '@jellyfin/sdk/lib/generated-client/models'
import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api'
import { getChannelApi } from '@jellyfin/sdk/lib/utils/api/channel-api'
import { getDeviceApi } from '@jellyfin/sdk/lib/utils/api/device-api'
import { getImageApi } from '@jellyfin/sdk/lib/utils/api/image-api'
import { getLocalizationApi } from '@jellyfin/sdk/lib/utils/api/localization-api'
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useApi } from '../../../api/session'
import { updateConfig, type PathChange } from './configQueue'
import { adminKey } from './keys'
import { uploadUserImage } from './raw'
import { userPolicyResource } from './resources'
import { useAdminMutation } from './useAdminMutation'
import { createUserSafely, type NewUserCalls } from '../users/createUser'
import { normaliseId } from '../overview/statsModel'

export const usersKeys = {
  all: () => adminKey('users'),
  list: () => adminKey('users', 'list'),
  one: (userId: string) => adminKey('users', 'one', userId),
  devices: (userId: string) => adminKey('users', 'devices', userId),
  ratings: () => adminKey('users', 'ratings'),
  providers: () => adminKey('users', 'providers'),
  channels: () => adminKey('users', 'channels'),
}

/** Every account, hidden and disabled ones included. */
export function useUsersList(): UseQueryResult<UserDto[]> {
  const api = useApi()
  return useQuery({
    queryKey: usersKeys.list(),
    staleTime: 15_000,
    retry: false,
    queryFn: async () => (await getUserApi(api).getUsers()).data,
  })
}

export function useUser(userId: string): UseQueryResult<UserDto> {
  const api = useApi()
  return useQuery({
    queryKey: usersKeys.one(userId),
    staleTime: 0,
    retry: false,
    queryFn: async () => (await getUserApi(api).getUserById({ userId })).data,
  })
}

/** The device-list rows whose last sign-in is `userId` (ids compared without dashes, any case). */
export function devicesUsedBy(devices: readonly DeviceInfoDto[], userId: string): DeviceInfoDto[] {
  const id = userId.replace(/-/g, '').toLowerCase()
  return devices.filter((d) => (d.LastUserId ?? '').replace(/-/g, '').toLowerCase() === id)
}

/**
 * The devices this user signed in from: the server's device list cut to their sign-ins, as the Devices page filter
 * does. `GET /Devices?userId=` answers the devices the user MAY use (every device unless access is limited), which
 * counted all 98 devices for everyone (audit F14).
 */
export function useUserDevices(userId: string): UseQueryResult<DeviceInfoDto[]> {
  const api = useApi()
  return useQuery({
    queryKey: usersKeys.devices(userId),
    staleTime: 60_000,
    queryFn: async () => devicesUsedBy((await getDeviceApi(api).getDevices()).data.Items ?? [], userId),
  })
}

/** The server's parental ratings, one entry per distinct value (several names can share one), lowest first. */
export function useParentalRatings(): UseQueryResult<ParentalRating[]> {
  const api = useApi()
  return useQuery({
    queryKey: usersKeys.ratings(),
    staleTime: 10 * 60_000,
    queryFn: async () => (await getLocalizationApi(api).getParentalRatings()).data,
  })
}

export interface Providers {
  auth: NameIdPair[]
  reset: NameIdPair[]
}

export function useAuthProviders(): UseQueryResult<Providers> {
  const api = useApi()
  return useQuery({
    queryKey: usersKeys.providers(),
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const a = getAuthenticationApi(api)
      const [auth, reset] = await Promise.all([a.getAuthProviders(), a.getPasswordResetProviders()])
      return { auth: auth.data, reset: reset.data }
    },
  })
}

/** Plugin channels (the "Channels" access list); usually none. */
export function useChannels(): UseQueryResult<BaseItemDto[]> {
  const api = useApi()
  return useQuery({
    queryKey: usersKeys.channels(),
    staleTime: 10 * 60_000,
    queryFn: async () => (await getChannelApi(api).getChannels()).data.Items ?? [],
  })
}

/**
 * Create, then (when not every library is allowed) restrict the libraries on a fresh copy of the new user's policy.
 * Resolves with the new user.
 */
export function useCreateUser() {
  const api = useApi()
  return useAdminMutation<{ name: string; password: string; allFolders: boolean; folders: string[]; lockoutAfter?: number }, UserDto>({
    // the safe order of createUser.ts: libraries saved and checked before the real password, deleted again on failure
    mutationFn: async (vars) => {
      const users = getUserApi(api)
      const calls: NewUserCalls = {
        create: async (name, password) => {
          const id = normaliseId((await users.createUserByName({ createUserByName: { Name: name, Password: password } })).data.Id)
          if (!id) throw new Error('Jellyfin returned no user id')
          return id
        },
        getPolicy: async (userId) => (await users.getUserById({ userId })).data.Policy ?? null,
        setPolicy: async (userId, userPolicy) => {
          await users.updateUserPolicy({ userId, userPolicy })
        },
        setPassword: async (userId, password) => {
          await users.updateUserPassword({ userId, updateUserPassword: password ? { NewPw: password } : { ResetPassword: true } })
        },
        remove: async (userId) => {
          await users.deleteUser({ userId })
        },
      }
      const id = await createUserSafely(calls, vars)
      return (await users.getUserById({ userId: id })).data
    },
    invalidate: [usersKeys.list()],
    silent: true,
  })
}

/** Makes the user an administrator or takes it away, saved at once (board S-Overview-Users), through the policy queue. */
export function useSetAdministrator(userId: string) {
  const api = useApi()
  return useAdminMutation<boolean>({
    mutationFn: async (admin) => {
      await updateConfig<UserPolicy>(userPolicyResource(api, userId), [{ path: ['IsAdministrator'], value: admin }])
    },
    invalidate: [usersKeys.one(userId), usersKeys.list()],
  })
}

/** Saves a user's draft: the policy paths through the policy queue, a new name through a fresh copy of the user. */
export async function saveUser(api: ReturnType<typeof useApi>, userId: string, policyChanges: readonly PathChange[], name: string | null): Promise<void> {
  if (policyChanges.length > 0) await updateConfig<UserPolicy>(userPolicyResource(api, userId), policyChanges)
  if (name != null) {
    const fresh = (await getUserApi(api).getUserById({ userId })).data
    await getUserApi(api).updateUser({ userId, userDto: { ...fresh, Name: name } })
  }
}

/** Set a new password (`password` non-empty) or remove it (`password` empty: a reset leaves the account without one). */
export function useSetPassword(userId: string) {
  const api = useApi()
  return useAdminMutation<string>({
    mutationFn: async (password) => {
      const users = getUserApi(api)
      if (password) await users.updateUserPassword({ userId, updateUserPassword: { NewPw: password } })
      else await users.updateUserPassword({ userId, updateUserPassword: { ResetPassword: true } })
    },
    invalidate: [usersKeys.one(userId), usersKeys.list()],
  })
}

export function useUploadUserPicture(userId: string) {
  const api = useApi()
  return useAdminMutation<Blob>({
    mutationFn: (file) => uploadUserImage(api, userId, file),
    invalidate: [usersKeys.one(userId), usersKeys.list()],
  })
}

export function useRemoveUserPicture(userId: string) {
  const api = useApi()
  return useAdminMutation({
    mutationFn: async () => {
      await getImageApi(api).deleteUserImage({ userId })
    },
    invalidate: [usersKeys.one(userId), usersKeys.list()],
  })
}

export function useDeleteUser() {
  const api = useApi()
  return useAdminMutation<string>({
    mutationFn: async (userId) => {
      await getUserApi(api).deleteUser({ userId })
    },
    invalidate: [usersKeys.list()],
  })
}
