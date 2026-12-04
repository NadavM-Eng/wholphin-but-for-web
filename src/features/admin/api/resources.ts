// The whole-object resources of the plan (server configuration, named configurations, a user's policy) as `ConfigResource`s for `configQueue`.
import type { Api } from '@jellyfin/sdk'
import type { ServerConfiguration, UserPolicy } from '@jellyfin/sdk/lib/generated-client/models'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import type { ConfigResource } from './configQueue'

/** Queue name of a resource: the server it lives on plus its own id, so two servers never share a queue. */
export function queueId(api: Api, resourceId: string): string {
  return `${api.basePath}|${resourceId}`
}

/** `/System/Configuration`. */
export function serverConfigResource(api: Api): ConfigResource<ServerConfiguration> {
  const sys = getSystemApi(api)
  return {
    id: queueId(api, 'system'),
    read: async () => (await sys.getConfiguration()).data,
    write: async (serverConfiguration) => {
      await sys.updateConfiguration({ serverConfiguration })
    },
  }
}

/** `/System/Configuration/{key}`: encoding, network, livetv, metadata, xbmcmetadata, branding. The shape is the caller's to name. */
export function namedConfigResource<T extends object>(api: Api, key: string): ConfigResource<T> {
  const sys = getSystemApi(api)
  return {
    id: queueId(api, `named:${key}`),
    read: async () => (await sys.getNamedConfiguration({ key })).data as unknown as T,
    write: async (body) => {
      await sys.updateNamedConfiguration({ key, body })
    },
  }
}

/**
 * One user's policy. It is posted whole; `AuthenticationProviderId` and `PasswordResetProviderId` of the fresh copy
 * survive because only the changed paths are applied to it.
 */
export function userPolicyResource(api: Api, userId: string): ConfigResource<UserPolicy> {
  const users = getUserApi(api)
  return {
    id: queueId(api, `policy:${userId}`),
    read: async () => {
      const policy = (await users.getUserById({ userId })).data.Policy
      // Never fall back to `{}`: a whole-object write of an empty policy would reset every right of the user.
      if (!policy) throw new Error(`User ${userId} came back without a policy`)
      return policy
    },
    write: async (userPolicy) => {
      await users.updateUserPolicy({ userId, userPolicy })
    },
  }
}
