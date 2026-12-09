// Tests the Request access queue rules: grouping and order, the badge count, connection state words and tone, the read-only key from the server's configuration, and the error words.
import { describe, expect, it } from 'vitest'
import type { AccessRow } from '../../../api/seerrAccess/types'
import { autoApproveKey, autoApproveShortKey, cleanKey, grantKey, errorKey, groupAsks, keyEditable, stateTone, waitingCount } from './accessModel'

const row = (id: string, state: AccessRow['state'], createdAt: string, decidedAt: string | null = null): AccessRow => ({
  id,
  jellyfinUserId: `u-${id}`,
  name: `Person ${id}`,
  reason: 'no_account',
  note: null,
  state,
  createdAt,
  decidedAt,
  decidedBy: null,
  declineReason: null,
  granted: null,
})

describe('groupAsks', () => {
  it('puts the longest waiting first, and the latest decision first', () => {
    const rows = [
      row('a', 'waiting', '2026-12-09T10:00:00Z'),
      row('b', 'waiting', '2026-12-08T10:00:00Z'),
      row('c', 'approved', '2026-12-01T10:00:00Z', '2026-12-02T10:00:00Z'),
      row('d', 'declined', '2026-12-01T10:00:00Z', '2026-12-05T10:00:00Z'),
    ]
    const { waiting, decided } = groupAsks(rows)
    expect(waiting.map((r) => r.id)).toEqual(['b', 'a'])
    expect(decided.map((r) => r.id)).toEqual(['d', 'c'])
    expect(waitingCount(rows)).toBe(2)
  })
})

describe('connection', () => {
  it('tones: connected is good, not connected is off, a problem is bad', () => {
    expect(stateTone('ok')).toBe('good')
    expect(stateTone('not_configured')).toBe('off')
    expect(stateTone('bad_key')).toBe('bad')
    expect(stateTone('unreachable')).toBe('bad')
    expect(stateTone('csrf_on')).toBe('bad')
  })

  it('a key from the server configuration is not edited here', () => {
    const base = { configured: true, state: 'ok' as const, checkedAt: null, seerrVersion: null, keyUser: null, address: null, seerrUsers: null, duplicateLinks: null }
    expect(keyEditable({ ...base, source: 'env' })).toBe(false)
    expect(keyEditable({ ...base, source: 'admin' })).toBe(true)
    expect(keyEditable({ ...base, configured: false, state: 'not_configured', source: null })).toBe(true)
    expect(keyEditable(undefined)).toBe(true)
  })

  it('trims a pasted key', () => {
    expect(cleanKey('  abc123 \n')).toBe('abc123')
  })
})

describe('errors', () => {
  it('says each known refusal in its own words, anything else plainly', () => {
    expect(errorKey({ code: 'unreachable', message: 'x' })).toBe('web_admin_access_error_unreachable')
    expect(errorKey({ code: 'user_gone' })).toBe('web_admin_access_error_user_gone')
    expect(errorKey({ code: 'env_key' })).toBe('web_admin_seerr_source_env')
    expect(errorKey(new Error('boom'))).toBe('web_admin_access_error_other')
    expect(errorKey(null)).toBe('web_admin_access_error_other')
  })
})

describe('autoApproveKey', () => {
  it('warns when Seerr will approve the person\'s requests by itself', () => {
    expect(autoApproveKey({ seerrUserId: 3, imported: true, autoApprove: 'all' })).toBe('web_admin_access_auto_all')
    expect(autoApproveKey({ seerrUserId: 3, imported: false, autoApprove: 'tv' })).toBe('web_admin_access_auto_tv')
    expect(autoApproveKey({ seerrUserId: 3, imported: true, autoApprove: 'none' })).toBeNull()
    expect(autoApproveKey(null)).toBeNull()
  })
})

describe('decided rows', () => {
  it('say what the person got and whether their requests approve themselves', () => {
    expect(grantKey({ seerrUserId: 1, imported: true, autoApprove: 'none' })).toBe('web_admin_access_got_new')
    expect(grantKey({ seerrUserId: 1, imported: false, autoApprove: 'none' })).toBe('web_admin_access_got_permission')
    expect(grantKey(null)).toBeNull()
    expect(autoApproveShortKey({ seerrUserId: 1, imported: true, autoApprove: 'movies' })).toBe('web_admin_access_auto_movies_short')
    expect(autoApproveShortKey({ seerrUserId: 1, imported: true, autoApprove: 'none' })).toBeNull()
  })
})
