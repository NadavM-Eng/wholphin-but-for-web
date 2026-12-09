// In-memory stand-in for Seerr access (development and tests): the connection, the list of asks and the viewer's own ask, with a console control `__wwSeerrAccessMock`.
import { SeerrAccessError, SEERR_ACCESS_ERROR_STATUS } from './errors'
import { ACCESS_NOTE_MAX, ASK_AGAIN_DAYS } from './types'
import type { SeerrAccessApi } from './client'
import type {
  AccessGrant,
  AccessReason,
  AccessRow,
  AccessState,
  MyAccess,
  SeerrAccessErrorCode,
  SeerrConnection,
  SeerrConnectionState,
} from './types'

/** What the mock's viewer can do in Seerr: request already, or which reason an ask of theirs records. */
export type MockStanding = 'can_request' | AccessReason

export interface SeerrAccessMockControl {
  /** Adds an ask (waiting unless `state` says otherwise) from someone else; returns the row. */
  addAsk(o?: { name?: string; jellyfinUserId?: string; reason?: AccessReason; note?: string | null; state?: AccessState }): AccessRow
  /** The connection the admin panel sees; `source` defaults to 'admin' when configured. */
  setConnection(state: SeerrConnectionState, source?: 'env' | 'admin'): void
  /** Who the viewer side is and what they can do in Seerr. */
  setViewer(o: { jellyfinUserId?: string; name?: string; standing?: MockStanding }): void
  /** The admin side answers `forbidden` while false (a non-administrator). */
  setAdmin(isAdmin: boolean): void
  /** That Jellyfin user no longer exists: approving or granting them answers `user_gone`. */
  markGone(jellyfinUserId: string): void
  /** The next call answers this error. */
  failNext(code: SeerrAccessErrorCode): void
  /** Back to the seeded list (`empty`: no asks at all), a working connection and a viewer with no account. */
  reset(o?: { empty?: boolean }): void
  snapshot(): { rows: AccessRow[]; connection: SeerrConnection; viewer: { jellyfinUserId: string; name: string; standing: MockStanding } }
}

export type MockSeerrAccessApi = SeerrAccessApi & { control: SeerrAccessMockControl }

const DAY_MS = 24 * 60 * 60 * 1000
const VIEWER_ID = 'f0000000000000000000000000000001'
const MOCK_ADMIN = 'a0000000000000000000000000000001'

export interface MockOptions {
  delayMs?: number
  now?: () => number
}

export function createMockSeerrAccessApi(opts: MockOptions = {}): MockSeerrAccessApi {
  const now = opts.now ?? (() => Date.now())
  const iso = (t: number) => new Date(t).toISOString()
  const wait = () => (opts.delayMs ? new Promise<void>((r) => setTimeout(r, opts.delayMs)) : Promise.resolve())

  let rows: AccessRow[] = []
  let connection: SeerrConnection
  let viewer: { jellyfinUserId: string; name: string; standing: MockStanding }
  let isAdmin = true
  let gone = new Set<string>()
  let failure: SeerrAccessErrorCode | null = null
  let seq = 0
  let seerrSeq = 20
  let rev = 0
  const listeners = new Set<(rev: number) => void>()

  const fail = (code: SeerrAccessErrorCode, message: string = code) => new SeerrAccessError(code, message, SEERR_ACCESS_ERROR_STATUS[code])
  const changed = () => {
    rev += 1
    for (const l of listeners) l(rev)
  }
  const clone = <T,>(v: T): T => structuredClone(v)

  function makeConnection(state: SeerrConnectionState, source: 'env' | 'admin' | null): SeerrConnection {
    const configured = state !== 'not_configured'
    const works = state === 'ok' || state === 'csrf_on' || state === 'jellyfin_login_off' || state === 'unsafe'
    return {
      configured,
      source: configured ? source ?? 'admin' : null,
      state,
      checkedAt: configured ? iso(now()) : null,
      seerrVersion: works ? '3.1.0' : null,
      keyUser: works ? 'Owner' : null,
      address: 'http://seerr:5055',
      seerrUsers: works ? 14 : null,
      duplicateLinks: works ? 0 : null,
    }
  }

  function row(o: { name: string; jellyfinUserId?: string; reason?: AccessReason; note?: string | null; state?: AccessState; ageMin?: number }): AccessRow {
    seq += 1
    const created = now() - (o.ageMin ?? 0) * 60_000
    const state = o.state ?? 'waiting'
    return {
      id: `ax-${seq}`,
      jellyfinUserId: o.jellyfinUserId ?? `f00000000000000000000000000001${String(seq).padStart(2, '0')}`,
      name: o.name,
      reason: o.reason ?? 'no_account',
      note: o.note ?? null,
      state,
      createdAt: iso(created),
      decidedAt: state === 'waiting' ? null : iso(created + 60_000),
      decidedBy: state === 'waiting' ? null : MOCK_ADMIN,
      declineReason: null,
      granted: state === 'approved' ? { seerrUserId: 20 + seq, imported: o.reason !== 'no_permission', autoApprove: 'none' } : null,
    }
  }

  function reset(o?: { empty?: boolean }) {
    seq = 0
    rows = o?.empty
      ? []
      : [
          row({ name: 'Maya', reason: 'no_account', note: 'For the kids’ cartoons', ageMin: 5 }),
          row({ name: 'Daniel', reason: 'no_permission', ageMin: 90 }),
          row({ name: 'Noa', reason: 'no_account', state: 'approved', ageMin: 60 * 26 }),
        ]
    connection = makeConnection('ok', 'admin')
    viewer = { jellyfinUserId: VIEWER_ID, name: 'You', standing: 'no_account' }
    isAdmin = true
    gone = new Set()
    failure = null
    changed()
  }
  reset()

  /** Every call: a little latency, then a pending `failNext`. */
  async function enter(admin: boolean): Promise<void> {
    await wait()
    if (failure) {
      const code = failure
      failure = null
      throw fail(code)
    }
    if (admin && !isAdmin) throw fail('forbidden')
  }

  /** Writes to Seerr need a working connection. */
  function needSeerr() {
    const s = connection.state
    if (s === 'ok') return
    if (s === 'not_configured') throw fail('not_configured')
    if (s === 'unreachable') throw fail('unreachable')
    throw fail(s)
  }

  const find = (id: string) => {
    const r = rows.find((x) => x.id === id)
    if (!r) throw fail('not_found')
    return r
  }

  const latestOfViewer = () =>
    rows.filter((r) => r.jellyfinUserId === viewer.jellyfinUserId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]

  function mine(): MyAccess {
    const r = latestOfViewer()
    if (!r) return { state: 'none', reason: null, at: null, canAskAgainAt: null, ownerNote: null }
    const declinedAt = r.state === 'declined' && r.decidedAt ? Date.parse(r.decidedAt) : null
    return {
      state: r.state,
      reason: r.reason,
      at: r.decidedAt ?? r.createdAt,
      canAskAgainAt: declinedAt == null ? null : iso(declinedAt + ASK_AGAIN_DAYS * DAY_MS),
      ownerNote: r.state === 'declined' ? r.declineReason : null,
    }
  }

  function giveAccess(jellyfinUserId: string, imported: boolean): AccessGrant {
    if (gone.has(jellyfinUserId)) throw fail('user_gone')
    if (jellyfinUserId === viewer.jellyfinUserId) viewer.standing = 'can_request'
    seerrSeq += 1
    return { seerrUserId: seerrSeq, imported, autoApprove: 'none' }
  }

  const control: SeerrAccessMockControl = {
    addAsk(o = {}) {
      const r = row({ name: o.name ?? 'Someone', jellyfinUserId: o.jellyfinUserId, reason: o.reason, note: o.note, state: o.state })
      rows.push(r)
      changed()
      return clone(r)
    },
    setConnection(state, source) {
      connection = makeConnection(state, source ?? 'admin')
    },
    setViewer(o) {
      viewer = { ...viewer, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) }
    },
    setAdmin(v) {
      isAdmin = v
    },
    markGone(id) {
      gone.add(id)
    },
    failNext(code) {
      failure = code
    },
    reset,
    snapshot: () => clone({ rows, connection, viewer }),
  }

  const api: SeerrAccessApi = {
    viewer: {
      async mine() {
        await enter(false)
        return mine()
      },
      async ask(note) {
        await enter(false)
        if (viewer.standing === 'can_request') return { state: 'approved', reason: null, at: iso(now()), canAskAgainAt: null, ownerNote: null }
        if (note != null && note.length > ACCESS_NOTE_MAX) throw fail('invalid', 'Note too long')
        const m = mine()
        if (m.state === 'waiting') return m
        if (m.canAskAgainAt && Date.parse(m.canAskAgainAt) > now()) throw fail('too_soon')
        rows.push(row({ name: viewer.name, jellyfinUserId: viewer.jellyfinUserId, reason: viewer.standing, note: note?.trim() || null }))
        changed()
        return mine()
      },
      async cancel() {
        await enter(false)
        const r = latestOfViewer()
        if (r?.state === 'waiting') {
          rows = rows.filter((x) => x !== r)
          changed()
        }
        return mine()
      },
    },
    admin: {
      async getConnection(check) {
        await enter(true)
        if (check && connection.configured) connection = { ...connection, checkedAt: iso(now()) }
        return clone(connection)
      },
      async testKey(apiKey) {
        await enter(true)
        if (connection.state === 'unreachable') return { ok: false, state: 'unreachable', seerrVersion: null }
        if (apiKey.trim().length < 8 || /bad/i.test(apiKey)) return { ok: false, state: 'bad_key', seerrVersion: null }
        return { ok: true, state: 'ok', seerrVersion: '3.1.0' }
      },
      async saveKey(apiKey) {
        await enter(true)
        if (connection.source === 'env') throw fail('env_key')
        if (connection.state === 'unreachable') throw fail('unreachable')
        if (apiKey.trim().length < 8 || /bad/i.test(apiKey)) throw fail('bad_key')
        connection = makeConnection('ok', 'admin')
        return clone(connection)
      },
      async removeKey() {
        await enter(true)
        if (connection.source === 'env') throw fail('env_key')
        connection = makeConnection('not_configured', null)
        return clone(connection)
      },
      async count() {
        await enter(true)
        return { waiting: rows.filter((r) => r.state === 'waiting').length }
      },
      async list(states) {
        await enter(true)
        return clone(rows.filter((r) => !states?.length || states.includes(r.state)))
      },
      async approve(id) {
        await enter(true)
        const r = find(id)
        if (r.state !== 'approved') {
          needSeerr()
          r.granted = giveAccess(r.jellyfinUserId, r.reason === 'no_account')
          r.state = 'approved'
          r.decidedAt = iso(now())
          r.decidedBy = MOCK_ADMIN
          r.declineReason = null
          changed()
        }
        return clone(r)
      },
      async decline(id, o) {
        await enter(true)
        const r = find(id)
        const reason = o?.reason?.trim() || null
        if (reason && reason.length > ACCESS_NOTE_MAX) throw fail('invalid', 'Reason too long')
        r.state = 'declined'
        r.decidedAt = iso(now())
        r.decidedBy = MOCK_ADMIN
        r.declineReason = reason
        changed()
        return clone(r)
      },
      async remove(id) {
        await enter(true)
        const r = find(id)
        if (r.state === 'waiting') throw fail('invalid', 'Decide it first')
        rows = rows.filter((x) => x !== r)
        changed()
      },
      async grant(jellyfinUserId) {
        await enter(true)
        needSeerr()
        const g = giveAccess(jellyfinUserId, true)
        rows.push({ ...row({ name: 'New account', jellyfinUserId, state: 'approved' }), reason: 'granted', granted: g })
        changed()
        return g
      },
      async events(onChange, signal, onStatus) {
        await enter(true)
        if (signal.aborted) return
        listeners.add(onChange)
        onStatus?.(true)
        await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }))
        listeners.delete(onChange)
        onStatus?.(false)
      },
    },
  }

  return { ...api, control }
}

let shared: MockSeerrAccessApi | null = null

/** The one mock the app uses in development, with a little latency; its control is on `globalThis.__wwSeerrAccessMock`. */
export function sharedMockSeerrAccessApi(): MockSeerrAccessApi {
  if (!shared) {
    shared = createMockSeerrAccessApi({ delayMs: 250 })
    Object.assign(globalThis, { __wwSeerrAccessMock: shared.control })
  }
  return shared
}
