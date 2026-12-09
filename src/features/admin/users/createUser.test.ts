// Add user's safe order: chosen libraries saved and checked before the real password is set; the account is deleted when a step fails.
import type { UserPolicy } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { createUserSafely, CreateUserError, type NewUserCalls } from './createUser'

function fake(opts: { failPolicy?: boolean; dropFolders?: boolean; failPassword?: boolean; failRemove?: boolean } = {}) {
  const users = new Map<string, { password: string | null; policy: UserPolicy }>()
  const log: string[] = []
  const calls: NewUserCalls = {
    create: async (_name, password) => {
      log.push('create')
      users.set('u1', { password, policy: { EnableAllFolders: true, EnabledFolders: [], IsHidden: true, AuthenticationProviderId: 'a', PasswordResetProviderId: 'r' } })
      return 'u1'
    },
    getPolicy: async (id) => users.get(id)?.policy ?? null,
    setPolicy: async (id, p) => {
      log.push('policy')
      if (opts.failPolicy) throw new Error('refused')
      users.get(id)!.policy = opts.dropFolders ? { ...p, EnabledFolders: [] } : p
    },
    setPassword: async (id, password) => {
      log.push(`password:${password ?? 'none'}`)
      if (opts.failPassword) throw new Error('refused')
      users.get(id)!.password = password
    },
    remove: async (id) => {
      log.push('remove')
      if (opts.failRemove) throw new Error('refused')
      users.delete(id)
    },
  }
  return { calls, users, log }
}

describe('createUserSafely', () => {
  it('saves exactly the chosen libraries, checks them, then sets the typed password', async () => {
    const { calls, users, log } = fake()
    const id = await createUserSafely(calls, { name: 'Dana', password: 'secret', allFolders: false, folders: ['AAAA-BBBB'] }, () => 'throwaway')
    expect(id).toBe('u1')
    expect(log).toEqual(['create', 'policy', 'password:secret'])
    expect(users.get('u1')).toMatchObject({ password: 'secret', policy: { EnableAllFolders: false, EnabledFolders: ['AAAA-BBBB'], IsHidden: true, LoginAttemptsBeforeLockout: -1 } })
  })

  it('locks after wrong passwords only when a limit is given (owner: never by default)', async () => {
    const { calls, users } = fake()
    await createUserSafely(calls, { name: 'Dana', password: 'x', allFolders: true, folders: [], lockoutAfter: 5 })
    expect(users.get('u1')?.policy.LoginAttemptsBeforeLockout).toBe(5)
  })

  it('creates with a throwaway password and leaves none when the owner typed none', async () => {
    const { calls, users, log } = fake()
    await createUserSafely(calls, { name: 'Kid', password: '', allFolders: true, folders: [] })
    expect(log[0]).toBe('create')
    expect(log).toContain('password:none')
    expect(users.get('u1')?.password).toBeNull()
  })

  it('deletes the account when the policy cannot be saved', async () => {
    const { calls, users } = fake({ failPolicy: true })
    const err = await createUserSafely(calls, { name: 'Dana', password: 'x', allFolders: false, folders: ['a'] }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(CreateUserError)
    expect(err).toMatchObject({ step: 'policy', removed: true })
    expect(users.size).toBe(0)
  })

  it('deletes the account when the saved libraries differ', async () => {
    const { calls, users } = fake({ dropFolders: true })
    await expect(createUserSafely(calls, { name: 'Dana', password: 'x', allFolders: false, folders: ['a'] })).rejects.toMatchObject({ step: 'verify', removed: true })
    expect(users.size).toBe(0)
  })

  it('deletes the account when the password cannot be set, and says when even that fails', async () => {
    const a = fake({ failPassword: true })
    await expect(createUserSafely(a.calls, { name: 'Dana', password: 'x', allFolders: true, folders: [] })).rejects.toMatchObject({ step: 'password', removed: true })
    const b = fake({ failPolicy: true, failRemove: true })
    await expect(createUserSafely(b.calls, { name: 'Dana', password: 'x', allFolders: false, folders: ['a'] })).rejects.toMatchObject({ removed: false, userId: 'u1' })
    expect(b.users.size).toBe(1)
  })
})
