// Approval against the sign-up mock and a fake Jellyfin: exact libraries, the safety values, delete on a failed or wrong policy, finishing and removing an unfinished approval, a fresh password for an expired link.
import type { UserPolicy } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { createMockSignupApi } from '../../../api/signup/mock'
import type { SignupRow } from '../../../api/signup'
import { kindOf } from './signupsModel'
import { ApprovalError, buildPolicy, isReset, makeSetupLink, oneTimePassword, policyMismatch, removeUnfinished, renewLink, runApproval, runReset, type ApprovalChoices, type JellyfinAccounts } from './approval'

/** Jellyfin's defaults for a new user (UserEntityExtensions.AddDefaultPermissions): every library, downloads, Live TV. */
const JF_DEFAULT: UserPolicy = {
  IsAdministrator: false,
  IsHidden: true,
  IsDisabled: false,
  EnableAllFolders: true,
  EnabledFolders: [],
  EnableContentDownloading: true,
  EnableLiveTvAccess: true,
  EnableMediaPlayback: true,
  EnableRemoteAccess: true,
  MaxActiveSessions: 0,
  AuthenticationProviderId: 'auth',
  PasswordResetProviderId: 'reset',
}

function fakeJellyfin(opts: { failSetPolicy?: boolean; ignoreFolders?: boolean; failRemove?: boolean; failPassword?: boolean } = {}) {
  const users = new Map<string, { name: string; password: string; policy: UserPolicy }>()
  const removed: string[] = []
  let n = 0
  const jf: JellyfinAccounts = {
    create: async (name, password) => {
      const id = `jf-${++n}`
      users.set(id, { name, password, policy: { ...JF_DEFAULT } })
      return id
    },
    setPassword: async (id, password) => {
      if (opts.failPassword) throw new Error('password refused')
      const u = users.get(id)
      if (!u) throw Object.assign(new Error('gone'), { response: { status: 404 } })
      u.password = password
    },
    getPolicy: async (id) => users.get(id)?.policy ?? null,
    setPolicy: async (id, p) => {
      if (opts.failSetPolicy) throw new Error('policy refused')
      const u = users.get(id)!
      u.policy = opts.ignoreFolders ? { ...p, EnabledFolders: [] } : { ...p }
    },
    unlock: async (id) => {
      const u = users.get(id)!
      if (!u.policy.IsDisabled) return false
      u.policy = { ...u.policy, IsDisabled: false, InvalidLoginAttemptCount: 0 }
      return true
    },
    remove: async (id) => {
      if (opts.failRemove) throw new Error('delete refused')
      removed.push(id)
      return users.delete(id) ? 'removed' : 'gone'
    },
  }
  return { jf, users, removed }
}

const CHOICES: ApprovalChoices = { libraryIds: ['lib-a'], downloads: false, liveTv: false, maxSessions: 0 }

function setup(jfOpts?: Parameters<typeof fakeJellyfin>[0]) {
  const signup = createMockSignupApi()
  const jf = fakeJellyfin(jfOpts)
  return { signup, ...jf, deps: { signup: signup.admin, jellyfin: jf.jf } }
}

describe('buildPolicy and policyMismatch', () => {
  it('keeps only the ticked libraries and overrides every safety value', () => {
    const p = buildPolicy({ ...JF_DEFAULT, IsAdministrator: true, IsHidden: false, EnableContentDeletion: true }, { libraryIds: ['x'], downloads: true, liveTv: false, maxSessions: 2 })
    expect(p).toMatchObject({ EnableAllFolders: false, EnabledFolders: ['x'], EnableContentDownloading: true, EnableLiveTvAccess: false, MaxActiveSessions: 2, IsAdministrator: false, IsHidden: true, EnableContentDeletion: false })
    expect(p.AuthenticationProviderId).toBe('auth')
    expect(p.LoginAttemptsBeforeLockout).toBe(-1)
    expect(buildPolicy(JF_DEFAULT, { ...CHOICES, lockoutAfter: 4 }).LoginAttemptsBeforeLockout).toBe(4)
  })
  it('compares folder ids in any form and order', () => {
    const sent = buildPolicy(JF_DEFAULT, { ...CHOICES, libraryIds: ['AAAA-BBBB', 'cc'] })
    expect(policyMismatch({ ...sent, EnabledFolders: ['cc', 'aaaabbbb'] }, sent)).toEqual([])
    expect(policyMismatch({ ...sent, EnableAllFolders: true }, sent)).toEqual(['EnableAllFolders'])
    expect(policyMismatch(null, sent)).toEqual(['Policy'])
  })
  it('makes a 32-character one-time password', () => {
    const a = oneTimePassword()
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}$/)
    expect(oneTimePassword()).not.toBe(a)
  })
})

describe('runApproval', () => {
  it('creates the account with exactly the ticked libraries and hands the one-time password over', async () => {
    const { signup, deps, users } = setup()
    const row = (await signup.admin.list(['pending'])).find((r) => r.id === 'fx-pending-en')!
    const steps: string[] = []
    const done = await runApproval(deps, row, 'movies4all', CHOICES, (s) => steps.push(s))
    expect(steps).toEqual(['begin', 'create', 'record', 'policy', 'verify', 'approve'])
    expect(done.state).toBe('approved')
    const [id, user] = [...users.entries()][0]!
    expect(done.jellyfinUserId).toBe(id)
    expect(user.policy).toMatchObject({ EnableAllFolders: false, EnabledFolders: ['lib-a'], EnableContentDownloading: false, EnableLiveTvAccess: false, IsHidden: true })
    expect((await signup.claim(signup.control.ticketOf(row.id)!)).oneTimePassword).toBe(user.password)
  })

  it('deletes the account and puts the request back when the policy call fails', async () => {
    const { signup, deps, users, removed } = setup({ failSetPolicy: true })
    const row = (await signup.admin.list()).find((r) => r.id === 'fx-pending-en')!
    const err = await runApproval(deps, row, 'movies4all', CHOICES).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApprovalError)
    expect(err).toMatchObject({ step: 'policy', account: 'removed' })
    expect(users.size).toBe(0)
    expect(removed).toHaveLength(1)
    expect((await signup.admin.list()).find((r) => r.id === row.id)?.state).toBe('pending')
  })

  it('deletes the account when the saved policy is not what was sent', async () => {
    const { signup, deps, users } = setup({ ignoreFolders: true })
    const row = (await signup.admin.list()).find((r) => r.id === 'fx-pending-en')!
    await expect(runApproval(deps, row, 'movies4all', CHOICES)).rejects.toMatchObject({ step: 'verify', account: 'removed' })
    expect(users.size).toBe(0)
  })

  it('leaves the request unfinished when Jellyfin refuses the delete', async () => {
    let t = Date.now()
    const signup = createMockSignupApi({ now: () => t })
    const jf = fakeJellyfin({ failSetPolicy: true, failRemove: true })
    const row = (await signup.admin.list()).find((r) => r.id === 'fx-pending-en')!
    await expect(runApproval({ signup: signup.admin, jellyfin: jf.jf }, row, 'movies4all', CHOICES)).rejects.toMatchObject({ account: 'left' })
    t += 3 * 60_000
    expect((await signup.admin.list()).find((r) => r.id === row.id)?.state).toBe('unfinished')
  })

  it('finishes an unfinished approval on its recorded account with a fresh password', async () => {
    const { signup, deps, users } = setup()
    users.set('fx-jf-unfinished', { name: 'Itai', password: 'unknown', policy: { ...JF_DEFAULT } })
    const row = (await signup.admin.list()).find((r) => r.id === 'fx-unfinished')!
    const done = await runApproval(deps, row, row.username, CHOICES)
    expect(done).toMatchObject({ state: 'approved', jellyfinUserId: 'fx-jf-unfinished' })
    expect(users.size).toBe(1)
    expect(users.get('fx-jf-unfinished')!.password).not.toBe('unknown')
    expect(users.get('fx-jf-unfinished')!.policy.EnableAllFolders).toBe(false)
  })

  it('stops at begin when another administrator holds the request', async () => {
    const { signup, deps, users } = setup()
    const row = (await signup.admin.list()).find((r) => r.id === 'fx-approving-other')!
    await expect(runApproval(deps, row, row.username, CHOICES)).rejects.toMatchObject({ step: 'begin', account: 'none' })
    expect(users.size).toBe(0)
  })
})

describe('removeUnfinished and makeSetupLink', () => {
  it('removes the half-made account and the request waits again', async () => {
    const { signup, deps, users } = setup()
    users.set('fx-jf-unfinished', { name: 'Itai', password: 'x', policy: { ...JF_DEFAULT } })
    const row = (await signup.admin.list()).find((r) => r.id === 'fx-unfinished')!
    expect((await removeUnfinished(deps, row)).state).toBe('pending')
    expect(users.size).toBe(0)
  })

  it('sets a fresh one-time password when the link has expired', async () => {
    const { signup, deps, users } = setup()
    users.set('fx-jf-link-expired', { name: 'Shir', password: 'old', policy: { ...JF_DEFAULT } })
    const row = (await signup.admin.list()).find((r) => r.id === 'fx-approved-link-expired')!
    const link = await makeSetupLink(deps, row, Date.now())
    const ticket = /#t=(.+)$/.exec(link.url)![1]!
    expect((await signup.claim(ticket)).oneTimePassword).toBe(users.get('fx-jf-link-expired')!.password)
  })

  it('makes a new link without touching the account while the password is valid', async () => {
    const { signup, deps, users } = setup()
    const row = (await signup.admin.list()).find((r) => r.id === 'fx-approved')!
    const link = await makeSetupLink(deps, row, Date.now())
    expect(link.url).toContain('#t=')
    expect(users.size).toBe(0)
  })
})

describe('runReset', () => {
  const asReset = (row: SignupRow): SignupRow => ({ ...row, kind: 'reset', deviceId: 'dev-1', deviceName: 'Edge on Windows' })

  it('sets a one-time password on the existing account, unlocks it, and hands the password over', async () => {
    const { signup, deps, users } = setup()
    users.set('jf-dana', { name: 'Dana', password: 'forgotten', policy: { ...JF_DEFAULT, IsDisabled: true } })
    const row = asReset((await signup.admin.list()).find((r) => r.id === 'fx-pending-he')!)
    expect(isReset(row)).toBe(true)
    const steps: string[] = []
    const done = await runReset(deps, row, 'jf-dana', { enable: true }, (s) => steps.push(s))
    expect(steps).toEqual(['begin', 'record', 'password', 'unlock', 'approve'])
    expect(done).toMatchObject({ state: 'approved', jellyfinUserId: 'jf-dana' })
    const user = users.get('jf-dana')!
    expect(user.policy.IsDisabled).toBe(false)
    expect(user.password).not.toBe('forgotten')
    expect((await signup.claim(signup.control.ticketOf(row.id)!)).oneTimePassword).toBe(user.password)
  })

  it('F3: a reset sent as a link retires the ticket of the device that asked; the new link from the owner claims the password', async () => {
    const { signup, deps, users } = setup()
    users.set('jf-dana', { name: 'Dana', password: 'old', policy: { ...JF_DEFAULT } })
    const row = asReset((await signup.admin.list()).find((r) => r.id === 'fx-pending-he')!)
    const asking = signup.control.ticketOf(row.id)!
    const approved = await runReset(deps, row, 'jf-dana', { enable: false, deliver: 'link' })
    const link = await makeSetupLink(deps, approved, Date.now())
    await expect(signup.claim(asking)).rejects.toBeTruthy()
    const fresh = /#t=(.+)$/.exec(link.url)![1]!
    expect((await signup.claim(fresh)).oneTimePassword).toBe(users.get('jf-dana')!.password)
  })

  it('leaves a disabled account disabled unless enabling was asked for', async () => {
    const { signup, deps, users } = setup()
    users.set('jf-dana', { name: 'Dana', password: 'old', policy: { ...JF_DEFAULT, IsDisabled: true } })
    const row = asReset((await signup.admin.list()).find((r) => r.id === 'fx-pending-he')!)
    const steps: string[] = []
    await runReset(deps, row, 'jf-dana', { enable: false }, (s) => steps.push(s))
    expect(steps).not.toContain('unlock')
    expect(users.get('jf-dana')!.policy.IsDisabled).toBe(true)
  })

  it('leaves the old password and puts the request back when the password cannot be set', async () => {
    const { signup, deps, users } = setup({ failPassword: true })
    users.set('jf-dana', { name: 'Dana', password: 'old', policy: { ...JF_DEFAULT } })
    const row = asReset((await signup.admin.list()).find((r) => r.id === 'fx-pending-he')!)
    await expect(runReset(deps, row, 'jf-dana', { enable: false })).rejects.toMatchObject({ step: 'password', account: 'untouched' })
    expect(users.get('jf-dana')!.password).toBe('old')
    expect((await signup.admin.list()).find((r) => r.id === row.id)?.state).toBe('pending')
  })

  it('never deletes the account when an unfinished reset is removed', async () => {
    const { signup, deps, users, removed } = setup()
    users.set('fx-jf-unfinished', { name: 'Itai', password: 'x', policy: { ...JF_DEFAULT } })
    const row = asReset((await signup.admin.list()).find((r) => r.id === 'fx-unfinished')!)
    expect((await removeUnfinished(deps, row)).state).toBe('pending')
    expect(removed).toEqual([])
    expect(users.has('fx-jf-unfinished')).toBe(true)
  })
})

describe('renewLink', () => {
  it('answers "ask for a new one" with a fresh password on the same ticket', async () => {
    const { signup, deps, users } = setup()
    users.set('fx-jf-link-expired', { name: 'Shir', password: 'old', policy: { ...JF_DEFAULT } })
    const ticket = signup.control.ticketOf('fx-approved-link-expired')!
    await signup.askNewLink(ticket)
    const row = (await signup.admin.list()).find((r) => r.id === 'fx-approved-link-expired')!
    expect(row.linkAskedAt).not.toBeNull()
    expect(kindOf(row, 'fx-admin-a', Date.now())).toBe('asked')
    const done = await renewLink(deps, row)
    expect(done.linkAskedAt).toBeNull()
    // the same ticket now claims the new password
    expect((await signup.claim(ticket)).oneTimePassword).toBe(users.get('fx-jf-link-expired')!.password)
  })
})
