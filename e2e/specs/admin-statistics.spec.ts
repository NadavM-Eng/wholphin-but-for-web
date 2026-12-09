// Admin Statistics against the test server with Seerr answered in the browser (there is no Seerr test instance): invented requests point at the test library's titles and the test server's people; the tiles, the chips, the "Nobody watched" view, the people table and the Jellyfin-only fallback.
import type { Page } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'
import type { AdminApi } from '../fixtures/adminApi'

const DAY = 86_400_000

interface Fixture {
  arrived: number
  waiting: number
}

/** Links the signed-in Jellyfin user to a pretend Seerr account (`permissions`: 2 admin, 32 request only). */
async function linkSeerr(page: Page) {
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('wholphin.session.v1') ?? '{}') as { state?: { mostRecent?: { serverId?: string; userId?: string } } }
    const cur = raw.state?.mostRecent
    const norm = (s: string) => s.replace(/-/g, '').toLowerCase()
    const key = `${norm(cur?.serverId ?? '')}:${norm(cur?.userId ?? '')}`
    const links = JSON.parse(localStorage.getItem('wholphin.seerr.links.v1') ?? '{}') as Record<string, unknown>
    links[key] = { method: 'jellyfin', username: 'invented-admin', seerrUserId: 1, linkedAt: Date.now() }
    localStorage.setItem('wholphin.seerr.links.v1', JSON.stringify(links))
  })
}

/** Answers every Seerr call in the browser: nothing reaches a real Seerr. Returns how the invented requests split. */
async function mockSeerr(page: Page, adminApi: AdminApi, permissions: number): Promise<Fixture> {
  const users = await adminApi.request<{ Id: string; Name: string }[]>('GET', '/Users')
  const items = (await adminApi.request<{ Items: { Id: string }[] }>('GET', '/Items?recursive=true&includeItemTypes=Movie&limit=6&sortBy=SortName')).Items
  const now = Date.now()
  const who = (i: number) => {
    const u = users[i % users.length]!
    return { id: 10 + (i % users.length), displayName: u.Name, jellyfinUserId: u.Id, permissions: 32 }
  }
  const results = [
    // in the library: arrived 2, 10 and 45 days ago...
    ...items.map((it, i) => ({
      id: 100 + i,
      status: 5,
      type: 'movie',
      is4k: false,
      createdAt: new Date(now - (60 - i * 8) * DAY).toISOString(),
      requestedBy: who(i),
      media: { tmdbId: 9000 + i, jellyfinMediaId: it.Id, mediaAddedAt: new Date(now - (45 - i * 8) * DAY).toISOString() },
    })),
    // ...and not yet: waiting, approved, declined
    { id: 200, status: 1, type: 'movie', createdAt: new Date(now - 2 * DAY).toISOString(), requestedBy: who(0), media: { tmdbId: 8001 } },
    { id: 201, status: 2, type: 'tv', createdAt: new Date(now - 3 * DAY).toISOString(), requestedBy: who(1), media: { tmdbId: 8002 } },
    { id: 202, status: 3, type: 'movie', createdAt: new Date(now - 4 * DAY).toISOString(), requestedBy: who(2), media: { tmdbId: 8003 } },
  ]
  await page.route('**/seerr-proxy/**', (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(/^.*\/api\/v1/, '')
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (path === '/settings/public') return json({ initialized: true, applicationTitle: 'Invented Seerr', mediaServerLogin: true })
    if (path === '/auth/me') return json({ id: 1, displayName: 'Invented Admin', permissions })
    if (path === '/request') {
      const take = Number(url.searchParams.get('take') ?? 20)
      const skip = Number(url.searchParams.get('skip') ?? 0)
      return json({ pageInfo: { page: Math.floor(skip / take) + 1, pages: Math.ceil(results.length / take), results: results.length, pageSize: take }, results: results.slice(skip, skip + take) })
    }
    if (/^\/movie\/\d+$/.test(path)) return json({ id: Number(path.split('/')[2]), title: `Invented Film ${path.split('/')[2]}`, releaseDate: '2025-05-01' })
    if (/^\/tv\/\d+$/.test(path)) return json({ id: Number(path.split('/')[2]), name: `Invented Show ${path.split('/')[2]}`, firstAirDate: '2024-02-01' })
    return json({})
  })
  return { arrived: items.length, waiting: 3 }
}

test.describe('Statistics', () => {
  test('requests and who watched them: tiles that filter, chips with counts, "Nobody watched" with its age, people', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    const fx = await mockSeerr(page, adminApi, 2)
    await app.goto('/admin')
    await linkSeerr(page)
    await app.goto('/admin/statistics')
    const root = app.pageRoot
    await expect(root.getByRole('heading', { level: 1, name: 'Statistics' })).toBeVisible()
    const total = fx.arrived + fx.waiting
    await expect(root.locator('[data-admin-figure="requests"] [data-tile-number]')).toHaveText(String(total), { timeout: 20_000 })
    await expect(root.locator('[data-admin-figure="requests"]')).toContainText(`${fx.arrived} arrived`)
    // the tile rule: slot 1 blue (no problem), the trouble tile red, a corner arrow on every tile (they filter)
    await expect(root.locator('[data-admin-figure="nobody"]')).toHaveAttribute('data-problem', 'true')
    await expect(root.locator('[data-admin-figure] svg[aria-hidden="true"]').first()).toBeVisible()

    // every request is a row; titles not in the library come from Seerr
    await expect(root.locator('[data-admin-stats-request]')).toHaveCount(total)
    await expect(root.locator('[data-admin-stats-request="200"]')).toContainText('Invented Film 8001')
    await expect(root.locator('[data-admin-stats-request="200"]')).toContainText('Waiting for approval')
    await expect(root.locator('[data-admin-stats-request="202"]')).toContainText('Declined')

    // "Not here yet" keeps the three that did not arrive, and lives in the address
    await root.getByRole('button', { name: /^Not here yet/ }).click()
    await expect(page).toHaveURL(/show=waiting/)
    await expect(root.locator('[data-admin-stats-request]')).toHaveCount(fx.waiting)

    // the trouble tile opens "Nobody watched" at 30 days, with the age line and Size
    await root.locator('[data-admin-figure="nobody"]').click()
    await expect(page).toHaveURL(/show=nobody/)
    await expect(root.getByText('Arrived more than', { exact: true })).toBeVisible()
    await expect(root.locator('[data-admin-panel="stats-requests"] th', { hasText: 'Size' })).toBeVisible()

    // the people table has one line per requester (the invented requests rotate through the test server's people)
    const people = await adminApi.request<{ Id: string }[]>('GET', '/Users')
    await expect(root.locator('[data-admin-stats-person]')).toHaveCount(Math.min(people.length, fx.arrived))

    // the search narrows the table
    await root.getByRole('button', { name: /^All/ }).first().click()
    await root.getByRole('textbox', { name: 'Search titles' }).fill('Invented Show')
    await expect(root.locator('[data-admin-stats-request]')).toHaveCount(1)
  })

  test('a Seerr account that sees only its own requests: the note and Jellyfin’s part', { tag: [TAG.admin] }, async ({ app, page, adminApi }) => {
    await mockSeerr(page, adminApi, 32)
    await app.goto('/admin')
    await linkSeerr(page)
    await app.goto('/admin/statistics')
    const root = app.pageRoot
    await expect(root.locator('[data-admin-stats-noseerr]')).toContainText('Showing only what Jellyfin knows')
    await expect(root.locator('[data-admin-figure="plays"]')).toBeVisible()
    await expect(root.locator('[data-admin-stats-request]')).toHaveCount(0)
  })
})
