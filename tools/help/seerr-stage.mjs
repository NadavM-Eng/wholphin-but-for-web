// For the Help guides' request pictures: our real server routes for Request content without a Seerr sign-in (server/seerrAccess), talking to the Seerr stand-in (never the real Seerr), with invented films; tools/help/shots.mjs routes a page's /wh-api/seerr* calls here.
//
// Same wiring as the sign-up developer's browser check of the feature. The key is made up for the stand-in.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Hono } from 'hono'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const imp = (f) => import(pathToFileURL(path.join(ROOT, f)).href)
const { createSeerrStandIn } = await imp('server/seerrAccess/seerrStandIn.ts')
const { createSeerrServerMode } = await imp('server/seerrAccess/serverMode.ts')

const KEY = 'helpGuideStandInKey0000000000000'
const SEERR = 'http://seerr-standin'

/** Invented titles only (no real films or shows in the guides). */
const FILMS = [
  { id: 900001, mediaType: 'movie', title: 'The Glass Orchard', releaseDate: '2024-05-10', overview: 'An invented film for the guide.', posterPath: null },
  { id: 900002, mediaType: 'movie', title: 'The Glass Orchard 2', releaseDate: '2026-02-01', overview: 'An invented sequel.', posterPath: null },
  { id: 900003, mediaType: 'tv', name: 'Orchard Stories', firstAirDate: '2025-01-01', overview: 'An invented show.', posterPath: null },
]
export const SEARCH_TEXT = 'Glass Orchard'

/**
 * Our server's Request content routes for one page: the test person has Seerr `permissions` (32 = may request,
 * 0 = an account without request permission). `jellyfinUrl` is the throwaway test server; `testUserId` the test person.
 */
export function seerrStage({ jellyfinUrl, testUserId, permissions }) {
  if (!/:(8097|8098)\b/.test(jellyfinUrl)) throw new Error('the Seerr stage only runs against a throwaway test server')
  const users = [
    { id: 1, jellyfinUserId: 'f'.repeat(32), displayName: 'Owner', email: 'owner@example.test', permissions: 2 },
    { id: 7, jellyfinUserId: testUserId, displayName: 'Test', email: 'test@example.test', permissions },
  ]
  const standIn = createSeerrStandIn({ apiKey: KEY, users })
  const seerr = new Hono()
  const through = async (c, body) => {
    const r = await standIn.app.fetch(new Request(new URL('/api/v1/auth/me', SEERR), { headers: c.req.raw.headers }))
    return r.status === 200 ? c.json(body) : c.json({ message: 'no' }, 403)
  }
  seerr.get('/api/v1/search', (c) => through(c, { page: 1, totalPages: 1, totalResults: FILMS.length, results: FILMS }))
  seerr.get('/api/v1/discover/*', (c) => through(c, { page: 1, totalPages: 1, totalResults: 0, results: [] }))
  seerr.all('*', (c) => standIn.app.fetch(c.req.raw))
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-help-seerr-'))
  const fetchImpl = (input, init) => {
    const u = new URL(input instanceof Request ? input.url : String(input))
    if (u.origin === SEERR) return seerr.fetch(new Request(u, init))
    return fetch(input, init)
  }
  const mode = createSeerrServerMode(
    { seerrServer: { jellyfinInternalUrl: jellyfinUrl, envKey: KEY, secret: null }, seerrUrl: SEERR, dataDir, trustProxy: true, upstreamTimeoutMs: 15000 },
    { fetchImpl },
  )
  const app = new Hono()
  app.route('/wh-api/seerr-access/admin', mode.admin)
  app.route('/wh-api/seerr-access', mode.access)
  app.route('/wh-api/seerr', mode.viewer)
  return {
    app,
    close: () => fs.rmSync(dataDir, { recursive: true, force: true }),
  }
}

/** Routes a Playwright context's config.json (Seerr in server mode) and /wh-api/seerr* calls to `stage`. */
export async function routeToStage(context, stage, host) {
  await context.route('**/config.json', async (route) => {
    const r = await route.fetch()
    const j = await r.json().catch(() => ({}))
    await route.fulfill({ response: r, json: { ...j, seerrServer: true } })
  })
  await context.route('**/wh-api/seerr**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const headers = Object.fromEntries(Object.entries(await req.allHeaders()).filter(([k]) => !k.startsWith(':')))
    const res = await stage.app.request(url.pathname + url.search, { method: req.method(), headers: { ...headers, host, 'x-forwarded-for': '192.168.1.20' }, body: req.postData() ?? undefined })
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) })
  })
}
