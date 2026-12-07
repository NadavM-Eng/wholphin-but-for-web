// Screenshot scenes of the admin Libraries pages (/admin/libraries, a library, Add library, Defaults); the busy scene answers its reads in the browser.
import type { Page } from '@playwright/test'
import type { Scene } from '../types.ts'

// TESTSRV_INSTANCE=admin npx tsx tools/shots/cli.ts --as admin --scene 'admin-librar*' --theme PURPLE --viewport wide,desktop,narrow --channel msedge
// Scenes never click Save, Add library, Remove or a scan button.

const hex = (n: number) => n.toString(16).padStart(31, '0')
const BUSY: [string, string, string[], number, number | null][] = [
  ['Shows', 'tvshows', ['/media/shows', '/media/shows-2', '/media/shows-3'], 1320, 31_880],
  ['Movies', 'movies', ['/media/movies'], 6904, null],
  ['4K Movies', 'movies', ['/media/movies-4k'], 842, null],
  ['Kids', 'mixed', ['/media/kids', '/media/kids-2'], 2315, null],
  ['Anime', 'tvshows', ['/media/anime'], 410, 9620],
  ['Music', 'music', ['/media/music', '/media/music-2', '/media/music-3', '/media/music-4'], 88_412, null],
  ['Documentaries', 'movies', ['/media/docs'], 1206, null],
  ['Concerts', 'musicvideos', ['/media/concerts'], 388, null],
  ['Home videos', 'homevideos', ['/media/home-videos'], 21_950, null],
]

async function busyLibraries(page: Page) {
  const now = await page.evaluate(() => Date.now())
  const folders = BUSY.map(([Name, CollectionType, Locations], i) => ({ Name, CollectionType, Locations, ItemId: `f${hex(i + 1)}`, LibraryOptions: { PathInfos: Locations.map((Path) => ({ Path })) } }))
  await page.routeWebSocket(/\/socket/, (ws) => ws.close())
  await page.route(/\/Library\/VirtualFolders(\?|$)/, (r) => r.fulfill({ json: folders }))
  await page.route(/\/Items\/Counts/, (r) => r.fulfill({ json: { MovieCount: 8952, SeriesCount: 1550, EpisodeCount: 41_500, SongCount: 88_412, AlbumCount: 6120 } }))
  await page.route(/\/Items\?/, (r) => {
    const u = new URL(r.request().url())
    const parent = u.searchParams.get('parentId')
    const i = folders.findIndex((f) => f.ItemId === parent)
    if (i < 0) return r.fallback()
    const types = u.searchParams.getAll('includeItemTypes').join(',')
    const total = types.includes('Episode') ? (BUSY[i]![4] ?? 0) : BUSY[i]![3]
    return r.fulfill({ json: { Items: [], TotalRecordCount: total } })
  })
  await page.route(/\/ScheduledTasks(\?|$)/, (r) =>
    r.fulfill({
      json: [
        {
          Name: 'Scan Media Library',
          Key: 'RefreshLibrary',
          Id: 'mock-scan',
          State: 'Running',
          CurrentProgressPercentage: 42,
          Category: 'Library',
          IsHidden: false,
          Triggers: [{ Type: 'IntervalTrigger', IntervalTicks: 12 * 36_000_000_000 }],
          LastExecutionResult: { StartTimeUtc: new Date(now - 86_400_000).toISOString(), EndTimeUtc: new Date(now - 86_400_000 + 14 * 60_000).toISOString(), Status: 'Completed' },
        },
      ],
    }),
  )
  await page.reload()
  await page.locator('[data-admin-library]').first().waitFor()
  await page.locator('[data-admin-bar]').first().waitFor()
}

async function ready(page: Page) {
  await page.locator('[data-admin-library]').first().waitFor()
}

/** The test server without its music library (answered in the browser): no Songs tile; Home videos and photos take its place. */
async function noMusic(page: Page) {
  await page.route(/\/Library\/VirtualFolders(\?|$)/, async (route) => {
    const res = await route.fetch()
    const list = (await res.json()) as { CollectionType?: string }[]
    await route.fulfill({ response: res, json: list.filter((f) => f.CollectionType !== 'music') })
  })
  await page.route(/\/Items\/Counts/, async (route) => {
    const res = await route.fetch()
    await route.fulfill({ response: res, json: { ...((await res.json()) as object), SongCount: 0, AlbumCount: 0 } })
  })
  await page.reload()
  await page.locator('[data-admin-figure="home"]').waitFor()
}

async function openAdd(page: Page) {
  await ready(page)
  await page.locator('[data-admin-action="add-library"]').click()
  await page.locator('[data-admin-folder-browser] [data-focusable]').first().waitFor()
}

async function openLibrary(page: Page) {
  await ready(page)
  await page.locator('[data-admin-library]').first().click()
  await page.locator('[data-admin-field="EnableRealtimeMonitor"]').waitFor()
  await page.locator('[data-admin-panel="images"], [data-admin-panel="extraction"]').first().waitFor()
}

/** A library with two unsaved changes so the bar and dots show; nothing is saved. */
async function dirtyLibrary(page: Page) {
  await openLibrary(page)
  await page.locator('[data-admin-field="EnableRealtimeMonitor"] [role="switch"]').click()
  await page.locator('[data-admin-field="SaveLocalMetadata"] [role="switch"]').click()
  await page.locator('[data-admin-save-bar]').waitFor()
}

async function defaults(page: Page) {
  await page.locator('[data-admin-field="EnableFolderView"]').waitFor()
}

async function dirtyDefaults(page: Page) {
  await defaults(page)
  await page.locator('[data-admin-field="EnableGroupingShowsIntoCollections"] [role="switch"]').click()
  await page.locator('[data-admin-save-bar]').waitFor()
}

const scene = (name: string, path: string, prepare: (page: Page) => Promise<void>, fullPage = true): Scene => ({
  name,
  group: 'admin',
  path,
  adminOnly: true,
  servers: ['test'],
  waitFor: 'h1',
  prepare,
  fullPage,
})

export const adminLibrariesScenes: Scene[] = [
  scene('admin-libraries', '/admin/libraries', ready),
  scene('admin-libraries-nomusic', '/admin/libraries', noMusic),
  scene('admin-libraries-busy', '/admin/libraries', busyLibraries),
  scene('admin-libraries-add', '/admin/libraries', openAdd, false),
  scene('admin-library', '/admin/libraries', openLibrary),
  scene('admin-library-dirty', '/admin/libraries', dirtyLibrary),
  scene('admin-library-defaults', '/admin/libraries/defaults', defaults),
  scene('admin-library-defaults-dirty', '/admin/libraries/defaults', dirtyDefaults),
]
