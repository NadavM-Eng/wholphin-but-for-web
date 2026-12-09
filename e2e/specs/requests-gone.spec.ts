// A title Seerr still calls "in your library" after its Jellyfin item is gone: Request content and Discover show it as no longer in the library with Request (never Play), a film Jellyfin has keeps Play, and Seerr's refusal is explained. Seerr is a stand-in answered here; Jellyfin is the throwaway server.
import type { Page, Route } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'

const ME = 5
const HERE = 9100001
const GONE = 9100002
/** A Jellyfin id the throwaway server never had. */
const MISSING_ID = 'feedfacefeedfacefeedfacefeedface'

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

/** Seerr as a stand-in: one film still in the library, one whose Jellyfin item is gone (and an old completed request for it). */
async function standInSeerr(page: Page, presentId: string) {
  const media = (tmdbId: number, jellyfinMediaId: string) => ({ id: tmdbId - 9100000, tmdbId, status: 5, jellyfinMediaId, requests: [] as unknown[] })
  const film = (tmdbId: number, title: string, jf: string) => ({ id: tmdbId, mediaType: 'movie', title, releaseDate: '2019-05-01', overview: '', posterPath: null, backdropPath: null, mediaInfo: media(tmdbId, jf) })
  const oldRequest = { id: 41, status: 5, type: 'movie', is4k: false, createdAt: '2025-03-01T10:00:00.000Z', requestedBy: { id: ME }, media: media(GONE, MISSING_ID) }
  const posts: string[] = []
  await page.route('**/seerr-proxy/api/v1/**', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.replace(/^.*\/api\/v1/, '')
    if (req.method() === 'POST' && path === '/request') {
      posts.push(req.postData() ?? '')
      return json(route, { message: 'Request for this media already exists.' }, 409)
    }
    if (req.method() !== 'GET') return json(route, {})
    if (path === '/settings/public') return json(route, { initialized: true, partialRequestsEnabled: true, applicationTitle: 'Stand-in' })
    if (path === '/auth/me') return json(route, { id: ME, displayName: 'Viewer', permissions: 32 })
    if (path === '/search') return json(route, { page: 1, totalPages: 1, totalResults: 2, results: [film(HERE, 'Harbor at Night', presentId), film(GONE, 'The Paper Lantern', MISSING_ID)] })
    if (path === '/request') return json(route, { pageInfo: { pages: 1, page: 1, results: 1 }, results: [oldRequest] })
    if (path === `/movie/${GONE}`) return json(route, { ...film(GONE, 'The Paper Lantern', MISSING_ID), credits: { cast: [], crew: [] }, mediaInfo: { ...media(GONE, MISSING_ID), requests: [oldRequest] } })
    if (path === `/movie/${HERE}`) return json(route, { ...film(HERE, 'Harbor at Night', presentId), credits: { cast: [], crew: [] } })
    if (/\/(similar|recommendations)$/.test(path)) return json(route, { page: 1, totalPages: 0, totalResults: 0, results: [] })
    if (/^\/user\/\d+\/quota$/.test(path)) return json(route, {})
    return json(route, {}, 404)
  })
  return posts
}

/** Records the stand-in Seerr link for the signed-in Jellyfin user. */
async function linkStandIn(page: Page) {
  await page.evaluate((me) => {
    const raw = JSON.parse(localStorage.getItem('wholphin.session.v1') ?? '{}') as { state?: { mostRecent?: { serverId?: string; userId?: string } } }
    const cur = raw.state?.mostRecent
    if (!cur?.serverId || !cur.userId) throw new Error('no session')
    const key = `${cur.serverId.replace(/-/g, '').toLowerCase()}:${cur.userId.replace(/-/g, '').toLowerCase()}`
    const links = JSON.parse(localStorage.getItem('wholphin.seerr.links.v1') ?? '{}') as Record<string, unknown>
    links[key] = { method: 'jellyfin', username: 'viewer', seerrUserId: me, linkedAt: Date.now() }
    localStorage.setItem('wholphin.seerr.links.v1', JSON.stringify(links))
  }, ME)
}

test('a title gone from Jellyfin shows as not in the library, with Request; one still there keeps Play', { tag: [TAG.desktop] }, async ({ page, app, api, guard }) => {
  guard.allow(/^http 409 POST \S+\/seerr-proxy\/api\/v1\/request$/, 'the stand-in refuses the request on purpose (409)')
  guard.allow(/^http 404 GET \S+\/seerr-proxy\/api\/v1\//, 'the stand-in answers only what these pages need')
  const present = (await api.items({ includeItemTypes: 'Movie', recursive: true, limit: 1 }))[0]
  test.skip(!present?.Id, 'the throwaway server has no film')
  const posts = await standInSeerr(page, present!.Id!.replace(/-/g, ''))
  await app.goto('/')
  await linkStandIn(page)

  // search results: Play for the film Jellyfin has, "No longer in the library" and Request for the gone one
  await app.goto('/requests?q=night')
  const here = page.locator(`[data-request-row="movie:${HERE}"]`)
  const gone = page.locator(`[data-request-row="movie:${GONE}"]`)
  await expect(here.locator('[data-request-action="play"]')).toBeVisible({ timeout: 20_000 })
  await expect(here.locator('[data-request-status="library"]')).toBeVisible()
  await expect(gone.locator('[data-request-status="gone"]')).toBeVisible()
  await expect(gone.locator('[data-request-action="play"]')).toHaveCount(0)

  // Seerr refuses (someone's request is open): the notice says why, with no pointless Try again
  await gone.locator('[data-request-action="request"]').click()
  const notice = page.locator('[data-request-notice="failed"]')
  await expect(notice.locator('[data-request-refusal="exists"]')).toBeVisible()
  await expect(notice.locator('[data-request-retry]')).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('requests-gone.png') })
  expect(posts).toHaveLength(1)
  expect(JSON.parse(posts[0])).toMatchObject({ mediaType: 'movie', mediaId: GONE })

  // "Your requests": the old completed request of the gone film offers Request again
  await app.goto('/requests')
  const mine = page.locator(`[data-request-row="movie:${GONE}"]`)
  await expect(mine.locator('[data-request-status="gone"]')).toBeVisible({ timeout: 20_000 })
  await expect(mine.locator('[data-request-action="request"]')).toBeVisible()

  // Discover's page of the gone film: Request, not "Go to"
  await app.goto(`/discover/movie/${GONE}`)
  await expect(page.getByRole('button', { name: /^request$/i }).first()).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('link', { name: /^go to$/i })).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('discover-gone.png') })
})
