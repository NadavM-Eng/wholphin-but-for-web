// A small Seerr stand-in for tests (never the real Seerr): API-key auth with X-Api-User exactly as Seerr 3.1.0 reads it, permissions, the user list, import from Jellyfin, requests with full user records, and a log of every call.
import { Hono, type Context } from 'hono'

/** Seerr 3.1.0 behaviour copied from its source (server/middleware/auth.ts, routes/user, routes/request), see the plan's section 7. */

export interface StandInUser {
  id: number
  jellyfinUserId: string | null
  displayName: string
  email: string
  permissions: number
}

export interface StandInRequest {
  id: number
  type: 'movie' | 'tv'
  status: number
  requestedById: number
  tmdbId: number
}

export interface StandInCall {
  method: string
  path: string
  query: string
  apiKey: string | null
  apiUser: string | null
  body: unknown
  headers: Record<string, string>
}

export interface StandInOptions {
  apiKey: string
  users?: StandInUser[]
  /** Jellyfin users Seerr's own Jellyfin settings would list (for import-from-jellyfin). */
  jellyfinUsers?: Array<{ Id: string; Name: string }>
  requests?: StandInRequest[]
  defaultPermissions?: number
}

const ADMIN = 2
const MANAGE_USERS = 8
const MANAGE_REQUESTS = 16
const REQUEST = 32
const REQUEST_VIEW = 16384
const REQUEST_MOVIE = 262144
const REQUEST_TV = 524288

const has = (perm: number, bit: number) => (perm & ADMIN) !== 0 || (perm & bit) !== 0

export function createSeerrStandIn(o: StandInOptions) {
  const state = {
    users: (o.users ?? []).map((u) => ({ ...u })),
    jellyfinUsers: o.jellyfinUsers ?? [],
    requests: (o.requests ?? []).map((r) => ({ ...r })),
    defaultPermissions: o.defaultPermissions ?? REQUEST,
    calls: [] as StandInCall[],
    /** Ignore X-Api-User (to test that our check notices a Seerr that acts as its owner). */
    ignoreApiUser: false,
    csrfProtection: false,
    mediaServerLogin: true,
    /** Answer this path with a 500 that carries internal detail (to test that viewers never see it). */
    failPath: null as string | null,
    nextUserId: 100,
    nextRequestId: 900,
  }
  const app = new Hono()

  const full = (u: StandInUser) => ({
    id: u.id,
    email: u.email,
    username: null,
    jellyfinUsername: u.displayName,
    jellyfinUserId: u.jellyfinUserId,
    userType: 3,
    permissions: u.permissions,
    avatar: `/avatarproxy/${u.jellyfinUserId ?? 'x'}`,
    displayName: u.displayName,
    createdAt: '2026-01-01T00:00:00.000Z',
  })

  /** auth.ts L13-32: the key, then X-Api-User or user 1. */
  function who(c: Context): StandInUser | null {
    if (c.req.header('x-api-key') !== o.apiKey) return null
    let id = 1
    const h = c.req.header('x-api-user')
    if (h && !state.ignoreApiUser) id = Number(h)
    return state.users.find((u) => u.id === id) ?? null
  }

  app.use('*', async (c, next) => {
    let body: unknown = null
    if (c.req.method !== 'GET' && c.req.method !== 'DELETE') {
      try {
        body = await c.req.raw.clone().json()
      } catch {
        body = null
      }
    }
    const url = new URL(c.req.url)
    state.calls.push({
      method: c.req.method,
      path: url.pathname,
      query: url.search,
      apiKey: c.req.header('x-api-key') ?? null,
      apiUser: c.req.header('x-api-user') ?? null,
      body,
      headers: Object.fromEntries([...c.req.raw.headers].map(([k, v]) => [k.toLowerCase(), v])),
    })
    if (state.csrfProtection && c.req.method !== 'GET') return c.json({ message: 'invalid csrf token' }, 403)
    if (state.failPath && url.pathname === state.failPath) return c.json({ message: 'SQLITE_ERROR: no such table: internal_detail' }, 500)
    await next()
  })

  const need = (c: Context, bit = 0) => {
    const u = who(c)
    if (!u || (bit && !has(u.permissions, bit))) return { refused: c.json({ message: 'You do not have permission to access this endpoint.' }, 403) }
    return { user: u }
  }

  app.get('/api/v1/status', (c) => c.json({ version: '3.1.0' }))
  app.get('/api/v1/settings/public', (c) => c.json({ initialized: true, mediaServerLogin: state.mediaServerLogin, mediaServerType: 2 }))
  app.get('/api/v1/settings/network', (c) => {
    const a = need(c, ADMIN)
    return a.refused ?? c.json({ csrfProtection: state.csrfProtection, trustProxy: false })
  })
  app.get('/api/v1/auth/me', (c) => {
    const a = need(c)
    return a.refused ?? c.json(full(a.user))
  })
  app.get('/api/v1/user', (c) => {
    const a = need(c)
    if (a.refused) return a.refused
    const take = Number(c.req.query('take') ?? 10)
    const skip = Number(c.req.query('skip') ?? 0)
    const page = state.users.slice(skip, skip + take)
    return c.json({ pageInfo: { pages: Math.ceil(state.users.length / take), pageSize: take, results: state.users.length, page: skip / take + 1 }, results: page.map(full) })
  })
  app.post('/api/v1/user/import-from-jellyfin', async (c) => {
    const a = need(c, MANAGE_USERS)
    if (a.refused) return a.refused
    const b = (await c.req.json()) as { jellyfinUserIds: string[] }
    const made = []
    for (const id of b.jellyfinUserIds) {
      if (state.users.some((u) => u.jellyfinUserId === id)) continue
      const j = state.jellyfinUsers.find((x) => x.Id === id)
      // Seerr makes a "ghost" user for an id Jellyfin does not list (user/index.ts L682-706)
      const u = { id: state.nextUserId++, jellyfinUserId: j ? id : null, displayName: j?.Name ?? '', email: j?.Name ?? '', permissions: state.defaultPermissions }
      state.users.push(u)
      made.push(full(u))
    }
    return c.json(made, 201)
  })
  app.get('/api/v1/user/:id/settings/permissions', (c) => {
    const a = need(c, MANAGE_USERS)
    if (a.refused) return a.refused
    const u = state.users.find((x) => x.id === Number(c.req.param('id')))
    return u ? c.json({ permissions: u.permissions }) : c.json({ message: 'User not found.' }, 404)
  })
  app.post('/api/v1/user/:id/settings/permissions', async (c) => {
    const a = need(c, MANAGE_USERS)
    if (a.refused) return a.refused
    const u = state.users.find((x) => x.id === Number(c.req.param('id')))
    if (!u) return c.json({ message: 'User not found.' }, 404)
    if (u.id === 1 || u.id === a.user.id) return c.json({ message: 'You do not have permission to modify this user' }, 403)
    u.permissions = ((await c.req.json()) as { permissions: number }).permissions
    return c.json({ permissions: u.permissions })
  })
  app.get('/api/v1/user/:id/quota', (c) => {
    const a = need(c)
    if (a.refused) return a.refused
    if (Number(c.req.param('id')) !== a.user.id && !has(a.user.permissions, MANAGE_USERS)) return c.json({ message: 'nope' }, 403)
    return c.json({ movie: { limit: 5, days: 7, used: 1, remaining: 4, restricted: false }, tv: { limit: 0, days: 7, used: 0, restricted: false } })
  })

  const reqJson = (r: StandInRequest) => {
    const by = state.users.find((u) => u.id === r.requestedById)
    return { id: r.id, type: r.type, status: r.status, media: { tmdbId: r.tmdbId }, requestedBy: by ? full(by) : null, modifiedBy: null }
  }

  app.get('/api/v1/movie/:id', (c) => {
    const a = need(c)
    if (a.refused) return a.refused
    const id = Number(c.req.param('id'))
    return c.json({ id, title: `Film ${id}`, mediaInfo: { requests: state.requests.filter((r) => r.tmdbId === id).map(reqJson) } })
  })
  app.get('/api/v1/search', (c) => {
    const a = need(c)
    return a.refused ?? c.json({ page: 1, totalPages: 1, totalResults: 0, results: [], query: c.req.query('query') })
  })
  app.get('/api/v1/service/radarr', (c) => {
    const a = need(c)
    return a.refused ?? c.json([{ id: 0, name: 'Radarr', is4k: false, isDefault: true }])
  })
  app.get('/api/v1/request/:id', (c) => {
    const a = need(c)
    if (a.refused) return a.refused
    const r = state.requests.find((x) => x.id === Number(c.req.param('id')))
    if (!r) return c.json({ message: 'Request not found.' }, 404)
    // request.ts L437-441: one's own, or MANAGE_REQUESTS or REQUEST_VIEW
    if (r.requestedById !== a.user.id && !has(a.user.permissions, MANAGE_REQUESTS) && !has(a.user.permissions, REQUEST_VIEW)) return c.json({ message: 'nope' }, 403)
    return c.json(reqJson(r))
  })
  app.post('/api/v1/request', async (c) => {
    const a = need(c)
    if (a.refused) return a.refused
    const b = (await c.req.json()) as { mediaType: 'movie' | 'tv'; mediaId: number }
    const can = has(a.user.permissions, REQUEST) || has(a.user.permissions, b.mediaType === 'movie' ? REQUEST_MOVIE : REQUEST_TV)
    if (!can) return c.json({ message: `You do not have permission to make ${b.mediaType} requests.` }, 403)
    const r = { id: state.nextRequestId++, type: b.mediaType, status: 1, requestedById: a.user.id, tmdbId: b.mediaId }
    state.requests.push(r)
    return c.json(reqJson(r), 201)
  })
  app.put('/api/v1/request/:id', async (c) => {
    const a = need(c)
    if (a.refused) return a.refused
    const r = state.requests.find((x) => x.id === Number(c.req.param('id')))
    return r ? c.json(reqJson(r)) : c.json({ message: 'Request not found.' }, 404)
  })
  app.delete('/api/v1/request/:id', (c) => {
    const a = need(c)
    if (a.refused) return a.refused
    state.requests = state.requests.filter((x) => x.id !== Number(c.req.param('id')))
    return c.body(null, 204)
  })
  app.all('*', (c) => c.json({ message: 'not documented' }, 404))

  return { app, state }
}
