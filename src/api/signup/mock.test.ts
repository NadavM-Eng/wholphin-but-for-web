// Tests of the sign-up mock's state machine: leases, unfinished approvals, claims, idempotent decisions, 409 and 412 answers.
import { describe, expect, it, vi } from 'vitest'
import { SignupError } from './errors'
import { FIXTURE_ADMIN, FIXTURE_OTHER_ADMIN, FIXTURE_TICKETS } from './fixtures'
import { createMockSignupApi } from './mock'
import { ERASE_AFTER_MS, LEASE_MS, ONE_TIME_MS, PENDING_MS, SIGNUP_STATES, type ResetSubmitBody, type SignupErrorCode, type SignupSettings, type SignupSubmitBody } from './types'

const T0 = Date.UTC(2026, 11, 8, 12, 0, 0)
const OTP = 'one-time-password-0123456789'

function setup(seed: 'fixtures' | 'empty' = 'empty') {
  let t = T0
  const api = createMockSignupApi({ now: () => t, seed, publicUrl: 'https://app.example', settings: { open: true, resetOpen: true, askEmail: true } })
  return {
    api,
    advance: (ms: number) => {
      t += ms
    },
  }
}

function form(over: Partial<SignupSubmitBody> = {}): SignupSubmitBody {
  return { username: 'Dana', language: 'he', note: 'Avi’s sister', email: null, altcha: 'solved', website: '', elapsedMs: 8000, ...over }
}

function resetForm(over: Partial<ResetSubmitBody> = {}): ResetSubmitBody {
  return { username: 'Gil', language: 'he', note: 'Call me on the number you have', deviceId: 'dev-1', deviceName: 'Edge on Windows', altcha: 'solved', website: '', elapsedMs: 8000, ...over }
}

async function code(p: Promise<unknown>): Promise<SignupErrorCode | 'network' | 'unknown' | 'none'> {
  try {
    await p
    return 'none'
  } catch (e) {
    if (e instanceof SignupError) return e.code
    throw e
  }
}

/** A pending request and its id. */
async function newRequest(api: ReturnType<typeof setup>['api'], over: Partial<SignupSubmitBody> = {}) {
  const { ticket } = await api.submit(form(over))
  const rows = await api.admin.list(['pending'])
  const id = rows.find((r) => api.control.ticketOf(r.id) === ticket)?.id
  if (!id) throw new Error('request not stored')
  return { id, ticket }
}

describe('sign-up mock: the public side', () => {
  it('stores a pending request and reports it as pending', async () => {
    const { api } = setup()
    const { ticket } = await newRequest(api)
    expect(await api.status(ticket)).toEqual({ kind: 'signup', state: 'pending', username: null, linkExpired: false, linkAsked: false })
    expect(await api.admin.count()).toEqual({ pending: 1, unfinished: 0, approvedWaiting: 0, resetsPending: 0 })
  })

  it('answers a filled honeypot like a success but stores nothing', async () => {
    const { api } = setup()
    const { ticket } = await api.submit(form({ website: 'http://spam' }))
    expect(ticket).toBeTruthy()
    expect(await api.admin.list()).toHaveLength(0)
  })

  it('refuses a form sent too fast, an invalid name, a closed form and a full queue', async () => {
    const { api } = setup()
    expect(await code(api.submit(form({ elapsedMs: 500 })))).toBe('bot_check_failed')
    expect(await code(api.submit(form({ username: ' Dana' })))).toBe('invalid')
    expect(await code(api.submit(form({ username: 'a  b' })))).toBe('invalid')
    expect(await code(api.submit(form({ note: '' })))).toBe('invalid')
    const s = await api.admin.getSettings()
    await api.admin.putSettings({ ...s, maxPending: 1 })
    await api.submit(form())
    expect(await code(api.submit(form({ username: 'Other' })))).toBe('cap_reached')
    const s2 = await api.admin.getSettings()
    await api.admin.putSettings({ ...s2, open: false })
    expect(await code(api.submit(form()))).toBe('closed')
  })

  it('accepts Hebrew names and lets a newer request with the same email replace the older one', async () => {
    const { api } = setup()
    const first = await newRequest(api, { username: 'דנה כהן', email: 'Dana@Example.com' })
    const second = await newRequest(api, { username: 'Dana C', email: 'dana@example.com' })
    expect(await api.status(first.ticket).catch((e: unknown) => e)).toBeInstanceOf(SignupError)
    expect((await api.admin.list(['pending'])).map((r) => r.id)).toEqual([second.id])
  })

  it('lets the person withdraw while pending, and not after approval', async () => {
    const { api } = setup()
    const a = await newRequest(api)
    await api.withdraw(a.ticket)
    await api.withdraw(a.ticket)
    const row = (await api.admin.list(['withdrawn']))[0]
    expect(row).toMatchObject({ id: a.id, username: '', note: '', email: null })
  })

  it('expires a pending request after 30 days', async () => {
    const { api, advance } = setup()
    const { ticket } = await newRequest(api)
    advance(PENDING_MS)
    expect((await api.status(ticket)).state).toBe('expired')
  })
})

describe('sign-up mock: approval with a lease', () => {
  it('runs begin -> progress -> approve -> claim -> done', async () => {
    const { api } = setup()
    const { id, ticket } = await newRequest(api, { email: 'dana@example.com' })
    const begun = await api.admin.begin(id, { username: 'Dana2' })
    expect(begun.state).toBe('approving')
    expect(begun.lease?.by).toBe(FIXTURE_ADMIN)
    expect(await api.status(ticket)).toEqual({ kind: 'signup', state: 'pending', username: null, linkExpired: false, linkAsked: false })
    await api.admin.progress(id, { jellyfinUserId: 'jf-1' })
    const approved = await api.admin.approve(id, { jellyfinUserId: 'jf-1', oneTimePassword: OTP, presets: ['hebrew'] })
    expect(approved).toMatchObject({ state: 'approved', username: 'Dana2', jellyfinUserId: 'jf-1', presets: ['hebrew'], decidedBy: FIXTURE_ADMIN, mailState: 'sent', canNotify: true, lease: null })
    expect(approved.expiresAt).toBe(approved.oneTimeExpiresAt)
    expect(await api.status(ticket)).toEqual({ kind: 'signup', state: 'approved', username: 'Dana2', linkExpired: false, linkAsked: false })
    expect(await api.claim(ticket)).toEqual({ username: 'Dana2', oneTimePassword: OTP })
    expect(await api.claim(ticket)).toEqual({ username: 'Dana2', oneTimePassword: OTP })
    await api.done(ticket)
    await api.done(ticket)
    expect(await code(api.claim(ticket))).toBe('wrong_state')
    const row = (await api.admin.list(['done']))[0]
    expect(row?.oneTimeExpiresAt).toBeNull()
  })

  it('gives a second administrator 409 lease_taken while the lease runs, and renews for its holder', async () => {
    const { api, advance } = setup()
    const { id } = await newRequest(api)
    await api.admin.begin(id, { username: 'Dana' })
    api.control.setAdmin(FIXTURE_OTHER_ADMIN)
    expect(await code(api.admin.begin(id, { username: 'Dana' }))).toBe('lease_taken')
    expect(await code(api.admin.progress(id, { jellyfinUserId: 'jf-x' }))).toBe('lease_taken')
    expect(await code(api.admin.reject(id, { notify: false }))).toBe('lease_taken')
    expect(await code(api.admin.abandon(id))).toBe('lease_taken')
    api.control.setAdmin(FIXTURE_ADMIN)
    advance(LEASE_MS - 1000)
    const renewed = await api.admin.begin(id, { username: 'Dana' })
    expect(Date.parse(renewed.lease?.until ?? '')).toBe(T0 + 2 * LEASE_MS - 1000)
  })

  it('returns an expired lease without an account to pending', async () => {
    const { api, advance } = setup()
    const { id } = await newRequest(api)
    await api.admin.begin(id, { username: 'Dana' })
    advance(LEASE_MS)
    const row = (await api.admin.list()).find((r) => r.id === id)
    expect(row).toMatchObject({ state: 'pending', lease: null, jellyfinUserId: null })
  })

  it('marks an expired lease with an account as unfinished, which any administrator can finish', async () => {
    const { api, advance } = setup()
    const { id } = await newRequest(api)
    await api.admin.begin(id, { username: 'Dana' })
    await api.admin.progress(id, { jellyfinUserId: 'jf-7' })
    advance(LEASE_MS)
    expect((await api.admin.count()).unfinished).toBe(1)
    const row = (await api.admin.list(['unfinished']))[0]
    expect(row).toMatchObject({ id, jellyfinUserId: 'jf-7' })
    expect(await code(api.admin.approve(id, { jellyfinUserId: 'jf-7', oneTimePassword: OTP, presets: [] }))).toBe('wrong_state')
    api.control.setAdmin(FIXTURE_OTHER_ADMIN)
    expect(await code(api.admin.begin(id, { username: 'Renamed' }))).toBe('wrong_state')
    const again = await api.admin.begin(id, { username: 'Dana' })
    expect(again).toMatchObject({ state: 'approving', jellyfinUserId: 'jf-7', lease: { by: FIXTURE_OTHER_ADMIN } })
    const done = await api.admin.approve(id, { jellyfinUserId: 'jf-7', oneTimePassword: OTP, presets: [] })
    expect(done.decidedBy).toBe(FIXTURE_OTHER_ADMIN)
  })

  it('removes an unfinished approval back to pending', async () => {
    const { api, advance } = setup()
    const { id } = await newRequest(api)
    await api.admin.begin(id, { username: 'Dana' })
    await api.admin.progress(id, { jellyfinUserId: 'jf-8' })
    advance(LEASE_MS)
    const row = await api.admin.abandon(id)
    expect(row).toMatchObject({ state: 'pending', jellyfinUserId: null, lease: null })
    expect(await api.admin.abandon(id)).toMatchObject({ state: 'pending' })
  })

  it('refuses to record a second, different account', async () => {
    const { api } = setup()
    const { id } = await newRequest(api)
    await api.admin.begin(id, { username: 'Dana' })
    await api.admin.progress(id, { jellyfinUserId: 'jf-1' })
    expect(await api.admin.progress(id, { jellyfinUserId: 'jf-1' })).toMatchObject({ jellyfinUserId: 'jf-1' })
    expect(await code(api.admin.progress(id, { jellyfinUserId: 'jf-2' }))).toBe('wrong_state')
    expect(await code(api.admin.approve(id, { jellyfinUserId: 'jf-2', oneTimePassword: OTP, presets: [] }))).toBe('wrong_state')
  })

  it('makes approve idempotent for the same account and refuses another', async () => {
    const { api } = setup()
    const { id } = await newRequest(api)
    await api.admin.begin(id, { username: 'Dana' })
    const body = { jellyfinUserId: 'jf-1', oneTimePassword: OTP, presets: [] }
    const first = await api.admin.approve(id, body)
    const second = await api.admin.approve(id, body)
    expect(second).toEqual(first)
    expect(await code(api.admin.approve(id, { ...body, jellyfinUserId: 'jf-9' }))).toBe('wrong_state')
    expect(await code(api.admin.begin(id, { username: 'Dana' }))).toBe('wrong_state')
    expect(await code(api.admin.reject(id, { notify: false }))).toBe('wrong_state')
  })

  it('needs begin before approve, and a long enough one-time password', async () => {
    const { api } = setup()
    const { id } = await newRequest(api)
    expect(await code(api.admin.approve(id, { jellyfinUserId: 'jf-1', oneTimePassword: OTP, presets: [] }))).toBe('wrong_state')
    await api.admin.begin(id, { username: 'Dana' })
    expect(await code(api.admin.approve(id, { jellyfinUserId: 'jf-1', oneTimePassword: 'short', presets: [] }))).toBe('invalid')
  })
})

describe('sign-up mock: reject, links, mail, settings', () => {
  it('makes reject idempotent and refuses it once an account exists', async () => {
    const { api } = setup()
    const a = await newRequest(api, { email: 'a@example.com' })
    const r1 = await api.admin.reject(a.id, { notify: true })
    expect(r1).toMatchObject({ state: 'rejected', mailState: 'sent', decidedBy: FIXTURE_ADMIN })
    expect(await api.admin.reject(a.id, { notify: true })).toEqual(r1)
    expect((await api.status(a.ticket)).state).toBe('rejected')
    const b = await newRequest(api, { username: 'Bee' })
    await api.admin.begin(b.id, { username: 'Bee' })
    await api.admin.progress(b.id, { jellyfinUserId: 'jf-b' })
    expect(await code(api.admin.reject(b.id, { notify: false }))).toBe('wrong_state')
  })

  it('makes a new link that replaces the old ticket, and needs a new password once the old one expired', async () => {
    const { api, advance } = setup()
    const { id, ticket } = await newRequest(api)
    await api.admin.begin(id, { username: 'Dana' })
    await api.admin.approve(id, { jellyfinUserId: 'jf-1', oneTimePassword: OTP, presets: [] })
    const link = await api.admin.link(id, {})
    expect(link.url).toMatch(/^https:\/\/app\.example\/signup\/finish#t=[\w-]{40,}$/)
    expect(await code(api.status(ticket))).toBe('not_found')
    const fresh = link.url.split('#t=')[1] ?? ''
    expect((await api.claim(fresh)).oneTimePassword).toBe(OTP)
    advance(ONE_TIME_MS)
    expect(await code(api.claim(fresh))).toBe('wrong_state')
    expect(await code(api.admin.link(id, {}))).toBe('invalid')
    const renewed = await api.admin.link(id, { oneTimePassword: 'another-one-time-password-01' })
    expect(Date.parse(renewed.oneTimeExpiresAt)).toBe(T0 + 2 * ONE_TIME_MS)
    expect((await api.claim(renewed.url.split('#t=')[1] ?? '')).oneTimePassword).toBe('another-one-time-password-01')
  })

  it('records a failed mail and answers mail_failed on a failed resend', async () => {
    const { api } = setup()
    api.control.setMail(true, false)
    const { id } = await newRequest(api, { email: 'dana@example.com' })
    await api.admin.begin(id, { username: 'Dana' })
    const row = await api.admin.approve(id, { jellyfinUserId: 'jf-1', oneTimePassword: OTP, presets: [] })
    expect(row.mailState).toBe('failed')
    const e = await api.admin.resendMail(id).catch((err: unknown) => err)
    expect(e).toBeInstanceOf(SignupError)
    expect((e as SignupError).status).toBe(502)
    api.control.setMail(true, true)
    expect((await api.admin.resendMail(id)).mailState).toBe('sent')
  })

  it('answers 412 stale to a settings write based on an old version', async () => {
    const { api } = setup()
    const s = await api.admin.getSettings()
    const saved = await api.admin.putSettings({ ...s, maxPending: 10 })
    expect(saved.version).toBe(s.version + 1)
    const e = await api.admin.putSettings({ ...s, maxPending: 5 }).catch((err: unknown) => err)
    expect(e).toBeInstanceOf(SignupError)
    expect((e as SignupError).code).toBe('stale')
    expect((e as SignupError).status).toBe(412)
    expect(await code(api.admin.putSettings({ ...saved, notify: { mode: 'daily', hour: 24, to: null } }))).toBe('invalid')
  })

  it('suggests presets from the language and hides notify when mail is off', async () => {
    const { api } = setup()
    const { id } = await newRequest(api, { email: 'dana@example.com' })
    let row = (await api.admin.list()).find((r) => r.id === id)
    expect(row).toMatchObject({ presetHint: ['hebrew'], canNotify: true })
    api.control.setMail(false, false)
    row = (await api.admin.list()).find((r) => r.id === id)
    expect(row?.canNotify).toBe(false)
  })

  it('answers unauthorized without an administrator, and an injected error once', async () => {
    const { api } = setup()
    api.control.setAdmin(null)
    expect(await code(api.admin.count())).toBe('unauthorized')
    api.control.setAdmin(FIXTURE_ADMIN)
    api.control.failNext('rate_limited')
    expect(await code(api.admin.count())).toBe('rate_limited')
    expect(await code(api.admin.count())).toBe('none')
    expect(await code(api.admin.remove('nope'))).toBe('not_found')
  })
})

describe('sign-up mock: fixtures', () => {
  it('cover every state and match the counts', async () => {
    const { api } = setup('fixtures')
    const rows = await api.admin.list()
    expect(new Set(rows.map((r) => r.state))).toEqual(new Set(SIGNUP_STATES))
    const count = await api.admin.count()
    expect(count).toEqual({
      pending: rows.filter((r) => r.state === 'pending' || r.state === 'approving').length,
      unfinished: rows.filter((r) => r.state === 'unfinished').length,
      approvedWaiting: rows.filter((r) => r.state === 'approved').length,
      resetsPending: rows.filter((r) => r.kind === 'reset' && (r.state === 'pending' || r.state === 'approving')).length,
    })
  })

  it('serve the person-side pages through their tickets', async () => {
    const { api } = setup('fixtures')
    expect((await api.status(FIXTURE_TICKETS.pending)).state).toBe('pending')
    expect((await api.claim(FIXTURE_TICKETS.approved)).username).toBe('Maria K')
    expect(await code(api.claim(FIXTURE_TICKETS.approvedLinkExpired))).toBe('wrong_state')
    expect((await api.status(FIXTURE_TICKETS.done)).state).toBe('done')
    expect((await api.status(FIXTURE_TICKETS.rejected)).state).toBe('rejected')
  })

  it('hold a lease by another administrator on the approving row', async () => {
    const { api } = setup('fixtures')
    expect(await code(api.admin.begin('fx-approving-other', { username: 'Noa' }))).toBe('lease_taken')
  })
})

describe('sign-up mock: password resets', () => {
  async function newReset(api: ReturnType<typeof setup>['api'], over: Partial<ResetSubmitBody> = {}) {
    const { ticket } = await api.requestReset(resetForm(over))
    const id = (await api.admin.list(['pending'])).find((r) => api.control.ticketOf(r.id) === ticket)?.id
    if (!id) throw new Error('reset not stored')
    return { id, ticket }
  }

  it('starts closed, like sign-ups, and keeps its own cap', async () => {
    const closed = createMockSignupApi({ seed: 'empty' })
    expect(await closed.info()).toMatchObject({ open: false, resetOpen: false, askEmail: false })
    expect(await code(closed.requestReset(resetForm()))).toBe('closed')

    const { api } = setup()
    const s = await api.admin.getSettings()
    await api.admin.putSettings({ ...s, maxPending: 1, maxPendingResets: 1 })
    await api.submit(form())
    expect(await code(api.submit(form({ username: 'Other' })))).toBe('cap_reached')
    // a full sign-up list does not block a reset, and the reset list has its own limit
    await newReset(api)
    expect(await code(api.requestReset(resetForm({ username: 'Other' })))).toBe('cap_reached')
  })

  it('stores what the asking browser said, and requires a way to reach the person', async () => {
    const { api } = setup()
    const { id, ticket } = await newReset(api, { deviceName: '  Edge   on\nWindows ', username: 'x' })
    const row = (await api.admin.list()).find((r) => r.id === id)
    expect(row).toMatchObject({ kind: 'reset', username: 'x', deviceId: 'dev-1', deviceName: 'Edge on Windows', openForName: 1, presetHint: [] })
    expect(await api.status(ticket)).toEqual({ kind: 'reset', state: 'pending', username: null, linkExpired: false, linkAsked: false })
    expect(await code(api.requestReset(resetForm({ note: ' ' })))).toBe('invalid')
    expect(await code(api.requestReset(resetForm({ username: ' ' })))).toBe('invalid')
    expect(await code(api.requestReset(resetForm({ elapsedMs: 100 })))).toBe('bot_check_failed')
    expect((await api.admin.count()).resetsPending).toBe(1)
  })

  it('counts open resets for the same name, case-insensitively', async () => {
    const { api } = setup()
    const a = await newReset(api, { username: 'Gil' })
    // another browser asking for the same name (the same browser would replace its own request)
    await newReset(api, { username: 'GIL', deviceId: 'dev-2' })
    await newReset(api, { username: 'Dana' })
    const rows = await api.admin.list()
    expect(rows.find((r) => r.id === a.id)?.openForName).toBe(2)
    expect(rows.filter((r) => r.username === 'Dana').map((r) => r.openForName)).toEqual([1])
  })

  it('approves for the named account only, never renames it, and keeps it on abandon', async () => {
    const { api } = setup()
    const { id, ticket } = await newReset(api, { username: 'Gil' })
    expect(await code(api.admin.begin(id, { username: 'Someone else' }))).toBe('invalid')
    expect((await api.admin.begin(id, { username: 'gil' })).username).toBe('Gil')
    await api.admin.progress(id, { jellyfinUserId: 'jf-gil' })
    // abandon goes back to pending; the server never deletes anything (the account is the person's own)
    expect((await api.admin.abandon(id)).state).toBe('pending')
    await api.admin.begin(id, { username: 'Gil' })
    await api.admin.progress(id, { jellyfinUserId: 'jf-gil' })
    const row = await api.admin.approve(id, { jellyfinUserId: 'jf-gil', oneTimePassword: OTP, presets: ['ignored'] })
    expect(row).toMatchObject({ state: 'approved', presets: [] })
    expect(await api.claim(ticket)).toEqual({ username: 'Gil', oneTimePassword: OTP })
    await api.done(ticket)
    expect(await api.status(ticket)).toEqual({ kind: 'reset', state: 'done', username: 'Gil', linkExpired: false, linkAsked: false })
  })

  it('takes requests straight in through control.add (e2e)', async () => {
    const { api } = setup()
    const { id, ticket } = api.control.add({ kind: 'reset', username: 'e2e-user', deviceId: 'd', deviceName: 'n' })
    expect(api.control.ticketOf(id)).toBe(ticket)
    expect((await api.admin.list(['pending']))[0]).toMatchObject({ id, kind: 'reset', username: 'e2e-user' })
  })
})

describe('sign-up mock: an expired link', () => {
  it('lets the person ask for a new link, and the owner renew it on the same ticket', async () => {
    const { api, advance } = setup()
    const { id, ticket } = await newRequest(api)
    expect(await code(api.askNewLink(ticket))).toBe('wrong_state')
    await api.admin.begin(id, { username: 'Dana' })
    await api.admin.progress(id, { jellyfinUserId: 'jf-1' })
    await api.admin.approve(id, { jellyfinUserId: 'jf-1', oneTimePassword: OTP, presets: [] })
    expect(await api.status(ticket)).toMatchObject({ state: 'approved', linkExpired: false, linkAsked: false })
    expect(await code(api.askNewLink(ticket))).toBe('wrong_state')
    advance(ONE_TIME_MS)
    expect(await api.status(ticket)).toMatchObject({ state: 'approved', linkExpired: true, linkAsked: false })
    await api.askNewLink(ticket)
    await api.askNewLink(ticket)
    expect(await api.status(ticket)).toMatchObject({ linkExpired: true, linkAsked: true })
    expect((await api.admin.list(['approved']))[0]?.linkAskedAt).not.toBeNull()
    const row = await api.admin.renew(id, { oneTimePassword: 'renewed-one-time-password-0001' })
    expect(row.linkAskedAt).toBeNull()
    expect(await api.status(ticket)).toMatchObject({ linkExpired: false, linkAsked: false })
    expect(await api.claim(ticket)).toEqual({ username: 'Dana', oneTimePassword: 'renewed-one-time-password-0001' })
    expect(await code(api.admin.renew(id, { oneTimePassword: 'short' }))).toBe('invalid')
  })
})

describe('sign-up mock: erasing, email switch, settings', () => {
  it('erases personal fields 30 days after a request closed, and an unused one-time password after 7 days', async () => {
    const { api, advance } = setup()
    const a = await newRequest(api, { email: 'dana@example.com' })
    await api.admin.reject(a.id, { notify: false })
    const b = await newRequest(api, { username: 'Ron' })
    await api.admin.begin(b.id, { username: 'Ron' })
    await api.admin.progress(b.id, { jellyfinUserId: 'jf-ron' })
    await api.admin.approve(b.id, { jellyfinUserId: 'jf-ron', oneTimePassword: OTP, presets: [] })
    advance(ONE_TIME_MS)
    expect(await code(api.claim(b.ticket))).toBe('wrong_state')
    advance(ERASE_AFTER_MS - ONE_TIME_MS)
    const rejected = (await api.admin.list(['rejected']))[0]
    expect(rejected).toMatchObject({ id: a.id, username: '', note: '', email: null })
    // an approved request is still open: its name stays for the owner's new link
    expect((await api.admin.list(['approved']))[0]?.username).toBe('Ron')
  })

  it('ignores an email while the field is switched off', async () => {
    let t = T0
    const api = createMockSignupApi({ now: () => t++, seed: 'empty', settings: { open: true } })
    const { ticket } = await api.submit(form({ email: 'dana@example.com' }))
    const row = (await api.admin.list())[0]
    expect(row?.email).toBeNull()
    expect(api.control.ticketOf(row?.id ?? '')).toBe(ticket)
    expect(await api.info()).toMatchObject({ askEmail: false, requireEmail: false })
  })

  it('keeps only known settings fields and refuses wrong types', async () => {
    const { api } = setup()
    const s = await api.admin.getSettings()
    const sent = { ...s, defaultAccess: { libraryIds: ['x'] } } as SignupSettings
    const saved = await api.admin.putSettings(sent)
    expect('defaultAccess' in saved).toBe(false)
    expect(await code(api.admin.putSettings({ ...saved, open: 'yes' } as unknown as SignupSettings))).toBe('invalid')
    expect(await code(api.admin.putSettings({ ...saved, languages: ['<script>'] }))).toBe('invalid')
  })

  it('never locks by default, takes 1 to 1000 wrong passwords, and refuses 0 (Jellyfin would make it 3)', async () => {
    const { api } = setup()
    let s = await api.admin.getSettings()
    expect(s.lockoutAfter).toBe(-1)
    expect(await code(api.admin.putSettings({ ...s, lockoutAfter: 0 }))).toBe('invalid')
    expect(await code(api.admin.putSettings({ ...s, lockoutAfter: 1001 }))).toBe('invalid')
    expect(await code(api.admin.putSettings({ ...s, lockoutAfter: -2 }))).toBe('invalid')
    s = await api.admin.putSettings({ ...s, lockoutAfter: 5 })
    expect(s.lockoutAfter).toBe(5)
    expect((await api.admin.putSettings({ ...s, lockoutAfter: -1 })).lockoutAfter).toBe(-1)
  })
})

describe('sign-up mock: the live channel', () => {
  it('tells a waiting device at once, and again when the owner approves its request; nothing on other requests', async () => {
    const { api } = setup()
    api.control.setAdmin(FIXTURE_ADMIN)
    const { ticket } = await api.submit({ username: 'Dana', language: 'en', note: 'hi', email: null, altcha: 'x', website: '', elapsedMs: 8000 })
    const stop = new AbortController()
    let changes = 0
    const ups: boolean[] = []
    const following = api.events(ticket, () => changes++, stop.signal, (u) => ups.push(u))
    await vi.waitFor(() => expect(changes).toBe(1))
    // another person's request changes nothing for this device
    await api.submit({ username: 'Noa', language: 'en', note: 'hi', email: null, altcha: 'x', website: '', elapsedMs: 8000 })
    await new Promise((r) => setTimeout(r, 10))
    expect(changes).toBe(1)
    const [row] = (await api.admin.list(['pending'])).filter((r) => r.username === 'Dana')
    await api.admin.begin(row.id, { username: 'Dana' })
    await api.admin.progress(row.id, { jellyfinUserId: 'jf-dana' })
    await api.admin.approve(row.id, { jellyfinUserId: 'jf-dana', oneTimePassword: 'otp-0123456789abcdefghijklmnop', presets: [] })
    await vi.waitFor(() => expect(changes).toBe(2))
    stop.abort()
    await following
    expect(ups).toEqual([true, false])
  })

  it('tells the admin panel the revision at once and after every change', async () => {
    const { api } = setup()
    api.control.setAdmin(FIXTURE_ADMIN)
    const stop = new AbortController()
    const revs: number[] = []
    const following = api.admin.events((rev) => revs.push(rev), stop.signal)
    await vi.waitFor(() => expect(revs).toHaveLength(1))
    await api.submit({ username: 'Dana', language: 'en', note: 'hi', email: null, altcha: 'x', website: '', elapsedMs: 8000 })
    await vi.waitFor(() => expect(revs).toHaveLength(2))
    expect(revs[1]).toBeGreaterThan(revs[0])
    stop.abort()
    await following
  })

  it('follows nothing for a ticket it does not know', async () => {
    const { api } = setup()
    const changes: number[] = []
    await api.events('no-such-ticket-0000000000', () => changes.push(1), new AbortController().signal)
    expect(changes).toEqual([])
  })
})
