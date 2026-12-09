// Tests of the Seerr access stand-in: the viewer's ask, the administrator's decisions, and the connection states the admin panel draws.
import { describe, expect, it } from 'vitest'
import { isSeerrAccessError } from './errors'
import { createMockSeerrAccessApi } from './mock'

describe('Seerr access mock', () => {
  it('walks an ask from waiting to approved, and the viewer can then request', async () => {
    const m = createMockSeerrAccessApi()
    m.control.reset({ empty: true })
    expect((await m.viewer.mine()).state).toBe('none')
    const asked = await m.viewer.ask('  for the kids  ')
    expect(asked).toMatchObject({ state: 'waiting', reason: 'no_account' })
    expect(await m.viewer.ask()).toEqual(asked)
    const [row] = await m.admin.list(['waiting'])
    expect(row).toMatchObject({ note: 'for the kids', name: 'You' })
    expect(await m.admin.count()).toEqual({ waiting: 1 })
    await m.admin.approve(row!.id)
    expect((await m.viewer.mine()).state).toBe('approved')
    expect(m.control.snapshot().viewer.standing).toBe('can_request')
  })

  it('shows a decline with the owner note and the date to ask again', async () => {
    let t = Date.parse('2026-12-09T20:00:00Z')
    const m = createMockSeerrAccessApi({ now: () => t })
    m.control.reset({ empty: true })
    await m.viewer.ask()
    const [row] = await m.admin.list()
    await m.admin.decline(row!.id, { reason: 'Let us talk on Saturday' })
    const mine = await m.viewer.mine()
    expect(mine).toMatchObject({ state: 'declined', ownerNote: 'Let us talk on Saturday', canAskAgainAt: '2026-12-16T20:00:00.000Z' })
    await expect(m.viewer.ask()).rejects.toSatisfy((e) => isSeerrAccessError(e, 'too_soon'))
    t += 8 * 24 * 60 * 60 * 1000
    expect((await m.viewer.ask()).state).toBe('waiting')
  })

  it('lets the viewer cancel a waiting ask', async () => {
    const m = createMockSeerrAccessApi()
    m.control.reset({ empty: true })
    await m.viewer.ask()
    expect((await m.viewer.cancel()).state).toBe('none')
    expect(await m.admin.count()).toEqual({ waiting: 0 })
  })

  it('needs a working connection to approve or grant, and refuses someone gone', async () => {
    const m = createMockSeerrAccessApi()
    const row = m.control.addAsk({ name: 'Ori', jellyfinUserId: 'aa' })
    for (const [state, code] of [['not_configured', 'not_configured'], ['unreachable', 'unreachable'], ['csrf_on', 'csrf_on']] as const) {
      m.control.setConnection(state)
      await expect(m.admin.approve(row.id)).rejects.toSatisfy((e) => isSeerrAccessError(e, code))
    }
    m.control.setConnection('ok')
    m.control.markGone('aa')
    await expect(m.admin.approve(row.id)).rejects.toSatisfy((e) => isSeerrAccessError(e, 'user_gone'))
    expect((await m.admin.grant('bb')).seerrUserId).toBeGreaterThan(0)
  })

  it('keeps the key write-only and refuses to change a key set in the server settings', async () => {
    const m = createMockSeerrAccessApi()
    expect(await m.admin.testKey('bad-key-123')).toMatchObject({ ok: false, state: 'bad_key' })
    const saved = await m.admin.saveKey('a-good-key-123')
    expect(JSON.stringify(saved)).not.toContain('a-good-key-123')
    m.control.setConnection('ok', 'env')
    await expect(m.admin.saveKey('another-key-1')).rejects.toSatisfy((e) => isSeerrAccessError(e, 'env_key'))
  })

  it('bumps the live revision on every change, and only for administrators', async () => {
    const m = createMockSeerrAccessApi()
    const ctl = new AbortController()
    const revs: number[] = []
    const live: boolean[] = []
    const following = m.admin.events((r) => revs.push(r), ctl.signal, (up) => live.push(up))
    while (!live.length) await new Promise((r) => setTimeout(r, 0))
    m.control.addAsk()
    ctl.abort()
    await following
    expect(revs).toHaveLength(1)
    expect(live).toEqual([true, false])
    m.control.setAdmin(false)
    await expect(m.admin.list()).rejects.toSatisfy((e) => isSeerrAccessError(e, 'forbidden'))
  })
})
