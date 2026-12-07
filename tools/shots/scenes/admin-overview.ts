// Screenshot scenes of the admin panel's Overview (/admin, design D); the widths, phone and RTL variants come from the run's flags.
import type { Page, Route } from '@playwright/test'
import type { Scene } from '../types.ts'

// Acceptance set (docs/spec/admin/build-plan.md 3.8), against the admin panel's own server (8098):
//   TESTSRV_INSTANCE=admin npm run shots -- --as admin --scene 'admin-overview*' --theme PURPLE --viewport admin,phone,narrow
//   TESTSRV_INSTANCE=admin npm run shots -- --as admin --scene 'admin-overview*' --theme PURPLE --viewport admin,phone --rtl
// Scenes never click Save, Restart or Shut down. The filled scenes answer every read the charts make in the browser
// (sessions, tasks, plugins, the Playback Reporting query, the activity log, libraries, people, item lookups), so
// their pictures do not depend on the server's history and nothing is written anywhere.

const TICKS_PER_SECOND = 10_000_000
const MINUTE = 60_000
const DAY = 86_400_000
const REMOTE = { SupportsRemoteControl: true, SupportedCommands: ['DisplayMessage'] }
const PLUGIN_ID = '5c53438191a343cb907a35aa02eb9d2c'

const hex = (n: number, len = 31) => n.toString(16).padStart(len, '0').slice(-len)
/** A fake id whose first hex digit names its library (0..f), so the item lookups can answer from the id alone. */
const itemId = (lib: number, n: number) => `${lib.toString(16)}${hex(n)}`
const libraryId = (lib: number) => `f${hex(lib + 1)}`

interface Fill {
  libraries: { name: string; share: number; transcoded: number }[]
  apps: [string, number][]
  people: string[]
  /** Plays per weekday at k = 1; multiplied by `k`. */
  k: number
  signInsPerDay: number
  failedPerDay: (rnd: () => number) => number
  sessions: (now: number) => unknown[]
  tasks: unknown[]
  /** Leave Playback Reporting out of the plugin list (the core fallback). */
  noPlugin?: boolean
}

const quiet: Fill = {
  libraries: [
    { name: 'Movies', share: 0.34, transcoded: 0.18 },
    { name: 'Shows', share: 0.38, transcoded: 0.09 },
    { name: 'Anime', share: 0.15, transcoded: 0.22 },
    { name: 'Music', share: 0.09, transcoded: 0 },
    { name: 'Home videos', share: 0.04, transcoded: 0.35 },
  ],
  apps: [
    ['Wholphin', 0.38],
    ['Wholphin Web', 0.27],
    ['Jellyfin Android TV', 0.17],
    ['Jellyfin Mobile', 0.11],
    ['Kodi', 0.04],
    ['Infuse', 0.03],
  ],
  people: ['Sam', 'Dana', 'Alex', 'Robin'],
  k: 1,
  signInsPerDay: 9,
  failedPerDay: (rnd) => (rnd() > 0.82 ? 1 + Math.round(rnd() * 2) : 0),
  sessions: (now) => [
    {
      Id: 'mock-s1',
      UserId: 'a0000000000000000000000000000001',
      UserName: 'Sam',
      Client: 'Wholphin Web',
      DeviceName: 'Chrome on Windows',
      DeviceId: 'mock-d1',
      ...REMOTE,
      NowPlayingItem: { Id: 'mock-i1', Type: 'Episode', Name: 'Salvage Rights', SeriesName: 'Orbital Drift', ParentIndexNumber: 1, IndexNumber: 4, RunTimeTicks: 2520 * TICKS_PER_SECOND },
      PlayState: { PositionTicks: 980 * TICKS_PER_SECOND, PlayMethod: 'DirectPlay', IsPaused: false },
    },
    {
      Id: 'mock-s2',
      UserId: 'a0000000000000000000000000000002',
      UserName: 'Dana',
      Client: 'Wholphin',
      DeviceName: 'Android TV',
      DeviceId: 'mock-d2',
      ...REMOTE,
      NowPlayingItem: { Id: 'mock-i2', Type: 'Movie', Name: 'Cosmos Laundromat', ProductionYear: 2015, RunTimeTicks: 730 * TICKS_PER_SECOND },
      PlayState: { PositionTicks: 524 * TICKS_PER_SECOND, PlayMethod: 'Transcode', IsPaused: false },
      TranscodingInfo: {
        VideoCodec: 'h264',
        AudioCodec: 'aac',
        IsVideoDirect: false,
        IsAudioDirect: true,
        Height: 1080,
        CompletionPercentage: 86,
        TranscodeReasons: ['VideoCodecNotSupported', 'VideoBitDepthNotSupported', 'ContainerNotSupported'],
      },
    },
    { Id: 'mock-s3', UserId: 'a0000000000000000000000000000003', UserName: 'Alex', Client: 'Wholphin Web', DeviceName: 'Firefox on Linux', DeviceId: 'mock-d3', ...REMOTE, LastActivityDate: new Date(now - MINUTE).toISOString() },
  ],
  tasks: [
    { Name: 'Scan Media Library', State: 'Running', CurrentProgressPercentage: 42, Id: 'mock-scan', Key: 'RefreshLibrary', Category: 'Library', IsHidden: false },
    { Name: 'Generate Trickplay Images', State: 'Running', CurrentProgressPercentage: 8, Id: 'mock-trickplay', Key: 'TrickplayImages', Category: 'Library', IsHidden: false },
    { Name: 'Clean Cache Directory', State: 'Idle', Id: 'mock-cache', Key: 'DeleteCacheFile', Category: 'Maintenance', IsHidden: false },
  ],
}

const NAMES = ['Avery', 'Blake', 'Casey', 'Drew', 'Emery', 'Finley', 'Gray', 'Harper', 'Indy', 'Jules', 'Kai', 'Lane', 'Morgan', 'Noor', 'Oakley', 'Parker', 'Quinn', 'Reese', 'Sage', 'Tatum', 'Uma', 'Vale', 'Wren', 'Xan', 'Yael', 'Zion', 'Sam', 'Dana', 'Robin', 'Jo']
const TITLES: [string, string | null, number | null, number | null][] = [
  ['Salvage Rights', 'Orbital Drift', 1, 4],
  ['The Long Night', 'Detective Moth', 2, 7],
  ['The Bakery on Elm Street', null, null, null],
  ['Big Buck Bunny', null, null, null],
  ['Sintel', null, null, null],
  ['Cosmos Laundromat', null, null, null],
  ['Spring', null, null, null],
  ['Dead Reckoning', 'Orbital Drift', 1, 5],
  ['First Case', 'Detective Moth', 1, 2],
]

const busy: Fill = {
  libraries: [
    { name: 'Shows', share: 0.27, transcoded: 0.09 },
    { name: 'Movies', share: 0.22, transcoded: 0.18 },
    { name: 'Kids', share: 0.14, transcoded: 0.05 },
    { name: 'Anime', share: 0.11, transcoded: 0.22 },
    { name: '4K Movies', share: 0.08, transcoded: 0.6 },
    { name: 'Music', share: 0.07, transcoded: 0 },
    { name: 'Documentaries', share: 0.06, transcoded: 0.12 },
    { name: 'Concerts', share: 0.03, transcoded: 0.3 },
    { name: 'Home videos', share: 0.02, transcoded: 0.35 },
  ],
  apps: quiet.apps,
  people: NAMES,
  k: 22,
  signInsPerDay: 130,
  failedPerDay: (rnd) => Math.round(rnd() * 4),
  sessions: () =>
    NAMES.map((who, i) => {
      const [name, series, season, episode] = TITLES[(i * 4) % TITLES.length]!
      const kind = i < 6 ? 'Transcode' : 'DirectPlay'
      return {
        Id: `mock-b${i}`,
        UserId: `b${hex(i)}`,
        UserName: who,
        Client: i % 3 ? 'Wholphin' : 'Wholphin Web',
        DeviceName: 'Living room TV',
        DeviceId: `mock-bd${i}`,
        ...REMOTE,
        NowPlayingItem: {
          Id: `mock-bi${i}`,
          Type: series ? 'Episode' : 'Movie',
          Name: name,
          ...(series ? { SeriesName: series, ParentIndexNumber: season, IndexNumber: episode } : {}),
          RunTimeTicks: 3000 * TICKS_PER_SECOND,
        },
        PlayState: { PositionTicks: Math.round(((8 + ((i * 37) % 88)) / 100) * 3000) * TICKS_PER_SECOND, PlayMethod: kind, IsPaused: i >= 26 },
        ...(kind === 'Transcode' ? { TranscodingInfo: { VideoCodec: 'h264', AudioCodec: 'aac', IsVideoDirect: false, IsAudioDirect: true, CompletionPercentage: 95, TranscodeReasons: ['VideoCodecNotSupported'] } } : {}),
      }
    }),
  tasks: [
    ...quiet.tasks.slice(0, 2),
    { Name: 'Extract Chapter Images', State: 'Running', CurrentProgressPercentage: 63, Id: 'mock-chapters', Key: 'ChapterImages', Category: 'Library', IsHidden: false },
  ],
}

/** The plays, sign-ins and answers of one filled scene, from a fixed seed. */
function generate(fill: Fill, now: number) {
  let seed = 7
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
  const pick = <T>(list: readonly [T, number][]): T => {
    let r = rnd()
    for (const [v, w] of list) {
      if ((r -= w) <= 0) return v
    }
    return list[list.length - 1]![0]
  }
  const today = new Date(now)
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  const rows: string[][] = []
  const log: Record<string, unknown>[] = []
  let logId = 1
  for (let d = 59; d >= 0; d--) {
    const day = midnight - d * DAY
    const wd = new Date(day).getDay()
    const base = wd === 5 || wd === 6 ? 30 : wd === 0 ? 26 : 16
    const plays = Math.round((base + rnd() * 9 + (59 - d) * 0.08) * fill.k * (d >= 30 ? 0.92 : 1))
    for (let p = 0; p < plays; p++) {
      const evening = rnd() < 0.7
      const hour = evening ? 18 + Math.floor(rnd() * 6) : wd === 0 || wd === 6 ? 10 + Math.floor(rnd() * 8) : 12 + Math.floor(rnd() * 6)
      const at = day + hour * 3_600_000 + Math.floor(rnd() * 3_600_000)
      if (at > now) continue
      const lib = pick(fill.libraries.map((l, i) => [i, l.share] as [number, number]))
      const transcoded = rnd() < fill.libraries[lib]!.transcoded
      const user = fill.people[Math.floor(rnd() * fill.people.length)]!
      const userId = `c${hex(fill.people.indexOf(user))}`
      const item = itemId(lib, Math.floor(rnd() * 400))
      const stamp = new Date(at).toISOString().slice(0, 19).replace('T', ' ')
      rows.push([stamp, userId, item, pick(fill.apps), transcoded ? 'Transcode (v:h264 a:aac)' : rnd() < 0.85 ? 'DirectPlay' : 'DirectStream', String(600 + Math.floor(rnd() * 4800))])
      log.push({ Id: logId++, Name: `${user} is playing an item`, Type: 'VideoPlayback', Date: new Date(at).toISOString(), UserId: userId, ItemId: item, Severity: 'Information' })
    }
    const ok = Math.round(fill.signInsPerDay * (0.6 + rnd() * 0.6))
    for (let s = 0; s < ok; s++) {
      const at = day + Math.floor(rnd() * DAY)
      if (at > now) continue
      log.push({ Id: logId++, Name: 'signed in', Type: 'AuthenticationSucceeded', Date: new Date(at).toISOString(), UserId: `c${hex(s % fill.people.length)}`, Severity: 'Information' })
    }
    const bad = fill.failedPerDay(rnd)
    for (let s = 0; s < bad; s++) {
      const at = Math.min(now - MINUTE, day + Math.floor(rnd() * DAY))
      log.push({ Id: logId++, Name: 'Failed login attempt from guest', Type: 'AuthenticationFailed', Date: new Date(at).toISOString(), UserId: '00000000000000000000000000000000', Severity: 'Error' })
    }
  }
  rows.sort((a, b) => a[0]!.localeCompare(b[0]!))
  log.sort((a, b) => String(b.Date).localeCompare(String(a.Date)))
  return { rows, log }
}

const json = (route: Route, body: unknown) => route.fulfill({ json: body })

/** Answers every read of the Overview from `fill`, keeps the socket down, and reloads so the first paint has it. */
async function fillPage(page: Page, fill: Fill) {
  // dates come from the page's own clock (the crawler freezes it)
  const now = await page.evaluate(() => Date.now())
  const { rows, log } = generate(fill, now)
  const libraries = fill.libraries.map((l, i) => ({ Name: l.name, ItemId: libraryId(i), CollectionType: l.name === 'Music' ? 'music' : 'movies', Locations: [] }))
  await page.routeWebSocket(/\/socket/, (ws) => ws.close())
  await page.route(/\/ScheduledTasks(\?|$)/, (r) => json(r, fill.tasks))
  await page.route(/\/Sessions(\?|$)/, (r) => json(r, fill.sessions(now)))
  await page.route(/\/Plugins(\?|$)/, async (r) => {
    const res = await r.fetch()
    const list = ((await res.json()) as { Id?: string }[]).filter((p) => p.Id?.replace(/-/g, '') !== PLUGIN_ID)
    await r.fulfill({ response: res, json: fill.noPlugin ? list : [...list, { Name: 'Playback Reporting', Version: '17.0.0.0', Id: PLUGIN_ID, Status: 'Active' }] })
  })
  await page.route(/\/System\/Configuration\/playback_reporting/, (r) => json(r, { MaxDataAge: 3, BackupPath: '', MaxBackupFiles: 5 }))
  await page.route(/\/System\/Configuration(\?|$)/, async (r) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, json: { ...((await res.json()) as object), ActivityLogRetentionDays: 90 } })
  })
  await page.route(/\/user_usage_stats\/submit_custom_query/, (r) => {
    const sql = String((r.request().postDataJSON() as { CustomQueryString?: string }).CustomQueryString ?? '')
    if (/localtime/.test(sql)) return json(r, { colums: ['x'], results: [['0']], message: '' })
    const since = /'([^']+)'/.exec(sql)?.[1] ?? ''
    return json(r, { colums: [], results: rows.filter((row) => row[0]! >= since), message: '' })
  })
  await page.route(/\/System\/ActivityLog\/Entries/, (r) => {
    const u = new URL(r.request().url())
    const start = Number(u.searchParams.get('startIndex') ?? 0)
    const limit = Number(u.searchParams.get('limit') ?? 100)
    const min = u.searchParams.get('minDate')
    const hasUser = u.searchParams.get('hasUserId')
    let items = min ? log.filter((e) => String(e.Date) >= min) : log
    if (hasUser === 'false') items = items.filter((e) => /^0+$/.test(String(e.UserId)))
    return json(r, { Items: items.slice(start, start + limit), TotalRecordCount: items.length, StartIndex: start })
  })
  await page.route(/\/Library\/VirtualFolders(\?|$)/, (r) => json(r, libraries))
  await page.route(/\/Users(\?|$)/, (r) => json(r, fill.people.map((name, i) => ({ Name: name, Id: `c${hex(i)}` }))))
  await page.route(/\/Items\?/, (r) => {
    const u = new URL(r.request().url())
    const ids = u.searchParams.getAll('ids').join(',')
    const parent = u.searchParams.get('parentId')
    if (!ids || !parent) return r.fallback()
    const lib = libraries.findIndex((l) => l.ItemId === parent)
    const found = ids.split(',').filter((id) => parseInt(id[0]!, 16) === lib)
    return json(r, { Items: found.map((Id) => ({ Id })), TotalRecordCount: found.length })
  })
  // a pending restart too, so the top bar shows "Restart needed" as in design D
  await page.route(/\/System\/Info(\?|$)/, async (route) => {
    const res = await route.fetch()
    const body = (await res.json()) as Record<string, unknown>
    await route.fulfill({ response: res, json: { ...body, HasPendingRestart: true } })
  })
  // volumes as in design D: name, free space and how full (used = free x p / (100 - p))
  const vols: [number, number][] = [[156.84, 95], [410, 89], [1190, 71], [2150, 52], [968, 48], [717, 23], [3480, 15]]
  await page.route(/\/System\/Info\/Storage/, (r) =>
    json(r, {
      Libraries: fill.libraries.slice(0, fill === busy ? 7 : 4).map((l, i) => {
        const [freeGiB, pct] = vols[fill === busy ? i : [0, 2, 4, 5][i]!]!
        const free = freeGiB * 2 ** 30
        return { Id: libraryId(i), Name: l.name, Folders: [{ Path: `/media/${l.name}`, FreeSpace: free, UsedSpace: (free * pct) / (100 - pct), DeviceId: `dev${i}` }] }
      }),
    }),
  )
  await page.reload()
  await page.locator('[data-admin-session]').first().waitFor()
  await page.locator('[data-admin-chart="per-day"]').waitFor()
}

export const fillQuiet = (page: Page) => fillPage(page, quiet)
const fillBusy = (page: Page) => fillPage(page, busy)
const fillCore = (page: Page) => fillPage(page, { ...quiet, noPlugin: true })

/** The quiet page with the transcoding session's reasons panel open (by a click, which pins it). */
async function openReasons(page: Page) {
  await fillQuiet(page)
  await page.locator('[data-admin-transcode]').first().click()
  await page.locator('[data-admin-reasons]').waitFor()
}

/** The quiet page with the "Send a message" dialog open for the first session. */
async function openMessage(page: Page) {
  await fillQuiet(page)
  await page.locator('[data-admin-session] [data-admin-session-action="message"]').first().click()
  await page.getByRole('dialog').waitFor()
}

/** The quiet page with the "Needs attention" list open from its tile. */
async function openAttention(page: Page) {
  await fillQuiet(page)
  await page.locator('[data-admin-figure="attention"]').click()
  await page.locator('[data-admin-attention-dialog]').waitFor()
}

/** The busy page with one compact row's buttons showing (keyboard focus on its title). */
async function busyFocus(page: Page) {
  await fillBusy(page)
  await page.locator('[data-admin-now-list] [data-admin-session] a').first().focus()
}

/** The quiet page with the hour grid's tip open on its busiest evening hour (keyboard: focus, then an arrow). */
async function hourTip(page: Page) {
  await fillQuiet(page)
  const grid = page.locator('[data-admin-chart="hours"]')
  await grid.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowLeft')
  await grid.locator('[data-admin-chart-tip]').waitFor()
}

/** Opens the drawer: the phone's sheet through its menu button, the desktop rail by hovering it. */
async function openDrawer(page: Page) {
  if (await page.locator('[data-shell-drawer="sheet"]').count()) await page.locator('header button').first().click()
  else await page.locator('[data-shell-drawer]').hover()
  await page.locator('[data-shell-drawer][data-open]').waitFor()
  await page.locator('[data-drawer-id="admin-back"]').waitFor()
}

/** The quiet page with the people filter open (a multiple choice). */
async function peopleOpen(page: Page) {
  await fillQuiet(page)
  await page.locator('[data-admin-people="person"]').click()
  await page.locator('[data-admin-people-list]').waitFor()
}

/** The quiet page with the Period drop-down open (the admin panel's own list, the chosen item checked). */
async function openSelect(page: Page) {
  await fillQuiet(page)
  await page.locator('[data-admin-select="period"]').click()
  await page.locator('[data-admin-select-list] [role="option"]').nth(2).hover()
}

/** The quiet page with a plugin waiting for the restart: the top bar says why. */
async function restartReason(page: Page) {
  await fillQuiet(page)
  await page.route(/\/Plugins(\?|$)/, (r) =>
    json(r, [
      { Name: 'Playback Reporting', Version: '17.0.0.0', Id: PLUGIN_ID, Status: 'Active' },
      { Name: 'Invented Subtitles', Version: '3.1.0.0', Id: 'f00d0000000000000000000000000001', Status: 'Restart' },
    ]),
  )
  await page.reload()
  await page.locator('[data-admin-restart-reason]').waitFor()
}

/** The quiet page with the Display menu open and "Lines between rows" turned on. */
async function displayMenu(page: Page) {
  await fillQuiet(page)
  await page.locator('[data-admin-filter-bar] [data-admin-action="display"]').click()
  const item = page.locator('[data-admin-display="row-lines"]')
  if ((await item.getAttribute('aria-checked')) !== 'true') await item.click()
  await page.locator('[data-admin-layout][data-admin-row-lines]').waitFor()
}

/** The busy page with lines between rows (the menu closed again). */
async function rowLines(page: Page) {
  await fillBusy(page)
  await page.locator('[data-admin-filter-bar] [data-admin-action="display"]').click()
  const item = page.locator('[data-admin-display="row-lines"]')
  if ((await item.getAttribute('aria-checked')) !== 'true') await item.click()
  await page.keyboard.press('Escape')
  await page.locator('[data-admin-layout][data-admin-row-lines]').waitFor()
}

/** The quiet page with the pointer on the Plays tile: lifted, brighter, its arrow showing. */
async function tileHover(page: Page) {
  await fillQuiet(page)
  await page.locator('[data-admin-figure="plays"]').hover()
}

/** Volumes on a Windows server: three libraries on one disk, one on another, a network share with no size. */
async function windowsVolumes(page: Page) {
  await fillQuiet(page)
  const GiB = 2 ** 30
  const folder = (Path: string, free: number, used: number, DeviceId: string | null) => ({ Path, FreeSpace: free * GiB, UsedSpace: used * GiB, DeviceId })
  await page.route(/\/System\/Info\/Storage/, (r) =>
    json(r, {
      ProgramDataFolder: folder('C:\\ProgramData\\Jellyfin\\Server', 180, 296, 'c'),
      Libraries: [
        { Id: libraryId(0), Name: 'Films', Folders: [folder('D:\\Media\\Films', 610, 3110, 'd')] },
        { Id: libraryId(1), Name: 'Series', Folders: [folder('D:\\Media\\Series', 610, 3110, 'd')] },
        { Id: libraryId(2), Name: 'Kids', Folders: [folder('D:\\Kids', 610, 3110, 'd')] },
        { Id: libraryId(3), Name: 'Music', Folders: [folder('E:\\Music', 1450, 410, 'e')] },
        { Id: 'a0000000000000000000000000000099', Name: 'Archive', Folders: [folder('\\\\nas\\archive', 0, 0, null)] },
      ],
    }),
  )
  await page.reload()
  await page.locator('[data-admin-disk-unmeasured]').waitFor()
}

const scene = (name: string, prepare?: (page: Page) => Promise<void>, fullPage = true): Scene => ({
  name,
  group: 'admin',
  path: '/admin',
  adminOnly: true,
  servers: ['test'],
  waitFor: 'h1',
  ...(prepare ? { prepare } : {}),
  fullPage,
})

export const adminOverviewScenes: Scene[] = [
  // the server as it is (its own plugin list and history)
  scene('admin-overview'),
  // design D's sample: two streams and one idle, about 845 plays in 30 days, Playback Reporting installed
  scene('admin-overview-live', fillQuiet),
  // design D on a busy server: 30 streams, about 18.5k plays, nine libraries, seven volumes
  scene('admin-overview-busy', fillBusy),
  // the same busy page with a compact row's buttons showing
  scene('admin-overview-busy-focus', busyFocus, false),
  // no Playback Reporting: plays from the activity log, no app chart, no direct/transcoded split
  scene('admin-overview-core', fillCore),
  scene('admin-overview-reasons', openReasons, false),
  // the numbers behind a chart: the hour grid's tip (plays and time watched) and the size legend
  scene('admin-overview-hour-tip', hourTip, false),
  scene('admin-overview-message', openMessage, false),
  scene('admin-overview-attention', openAttention, false),
  scene('admin-overview-drawer', openDrawer, false),
  // the owner's eleven fixes (2026-12-04): drop-down, restart reason, display menu and row lines, tile hover, Windows volumes
  scene('admin-overview-select', openSelect, false),
  scene('admin-overview-people', peopleOpen, false),
  scene('admin-overview-restart-reason', restartReason, false),
  scene('admin-overview-display', displayMenu, false),
  scene('admin-overview-lines', rowLines),
  scene('admin-overview-tile-hover', tileHover, false),
  scene('admin-overview-volumes', windowsVolumes),
]
