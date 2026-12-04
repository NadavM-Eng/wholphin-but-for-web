// Tests of the whole-object resources: a user without a policy is an error, and queue names include the server.
import type { Api } from '@jellyfin/sdk'
import { describe, expect, it, vi } from 'vitest'

const getUserById = vi.fn()
vi.mock('@jellyfin/sdk/lib/utils/api/user-api', () => ({ getUserApi: () => ({ getUserById, updateUserPolicy: vi.fn() }) }))

import { namedConfigResource, serverConfigResource, userPolicyResource } from './resources'

const api = (basePath: string) => ({ basePath }) as unknown as Api

describe('userPolicyResource.read', () => {
  it('returns the policy', async () => {
    getUserById.mockResolvedValueOnce({ data: { Policy: { IsAdministrator: true } } })
    await expect(userPolicyResource(api('http://a'), 'u').read()).resolves.toEqual({ IsAdministrator: true })
  })

  it('throws when the answer has no policy instead of returning {}', async () => {
    getUserById.mockResolvedValueOnce({ data: { Name: 'x' } })
    await expect(userPolicyResource(api('http://a'), 'u').read()).rejects.toThrow(/without a policy/)
  })
})

describe('queue ids', () => {
  it('differ between servers for the same resource', () => {
    expect(serverConfigResource(api('http://a')).id).not.toBe(serverConfigResource(api('http://b')).id)
    expect(namedConfigResource(api('http://a'), 'network').id).not.toBe(namedConfigResource(api('http://b'), 'network').id)
    expect(userPolicyResource(api('http://a'), 'u').id).not.toBe(userPolicyResource(api('http://b'), 'u').id)
  })
})
