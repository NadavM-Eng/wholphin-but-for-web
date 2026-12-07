// Screenshot scenes of Devices and activity (/admin/activity, /admin/devices, a device): the server as it is, and a busy household answered in the browser with invented people, devices and plays (nothing is written anywhere).
import type { Page, Route } from '@playwright/test'
import type { Scene } from '../types.ts'

// TESTSRV_INSTANCE=admin npx tsx tools/shots/cli.ts --as admin --scene 'admin-activity*,admin-device*' --theme PURPLE --viewport admin-1536x864 --channel msedge
// Scenes never click Remove, Sign out all others or the clean-up's Remove button.

const PLUGIN_ID = '5c53438191a343cb907a35aa02eb9d2c'
const MINUTE = 60_000
const DAY = 86_400_000
const TICKS = 10_000_000
const hex = (n: number, len = 31) => n.toString(16).padStart(len, '0').slice(-len)
const userId = (i: number) => `d${hex(i)}`
const json = (route: Route, body: unknown) => route.fulfill({ json: body })

const PEOPLE = ['Sam', 'Dana', 'Alex', 'Robin', 'Jo', 'Kids', 'Guest', 'Avery', 'Harper', 'Oakley', 'Casey', 'Jules', 'Quinn', 'Emery', 'Lane', 'Sage']
const DEVICES: { id: string; name: string; app: string; version: string; user: number; daysAgo: number }[] = [
  { id: 'dev-office', name: 'Office PC', app: 'Wholphin Web', version: '0.9.0', user: 0, daysAgo: 0.001 },
  { id: 'dev-living', name: 'Living room TV', app: 'Wholphin', version: '0.9.0', user: 1, daysAgo: 0.002 },
  { id: 'dev-den', name: 'Den TV', app: 'Jellyfin Android TV', version: '0.18.0', user: 3, daysAgo: 0.09 },
  { id: 'dev-phone-sam', name: 'Phone', app: 'Wholphin Web', version: '0.9.0', user: 0, daysAgo: 1 },
  { id: 'dev-kids', name: 'Kids tablet', app: 'Jellyfin Mobile', version: '2.6.0', user: 5, daysAgo: 1.1 },
  { id: 'dev-laptop', name: 'Laptop', app: 'Wholphin Web', version: '0.9.0', user: 4, daysAgo: 1.2 },
  { id: 'dev-phone-guest', name: 'Phone', app: 'Wholphin Web', version: '0.8.0', user: 6, daysAgo: 17 },
  { id: 'dev-bedroom', name: 'Bedroom TV', app: 'Wholphin', version: '0.8.0', user: 1, daysAgo: 25 },
  { id: 'dev-old', name: 'Old laptop', app: 'Wholphin Web', version: '0.7.0', user: 3, daysAgo: 81 + 30 },
  { id: 'dev-test', name: 'Test machine', app: 'Wholphin Web', version: '0.6.0', user: 2, daysAgo: 105 },
  { id: 'dev-car', name: 'Car tablet', app: 'Jellyfin Mobile', version: '2.4.0', user: 5, daysAgo: 157 },
  { id: 'dev-guest-2', name: 'Spare phone', app: 'Jellyfin Mobile', version: '2.3.0', user: 6, daysAgo: 216 },
]
const ITEMS: { id: string; name: string; series?: string; s?: number; e?: number; min: number }[] = [
  { id: `a${hex(1)}`, name: 'Salvage Rights', series: 'Orbital Drift', s: 1, e: 4, min: 44 },
  { id: `a${hex(2)}`, name: 'Dead Reckoning', series: 'Orbital Drift', s: 1, e: 3, min: 42 },
  { id: `a${hex(3)}`, name: 'The Lamp', series: 'Detective Moth', s: 2, e: 7, min: 46 },
  { id: `a${hex(4)}`, name: 'The Bakery on Elm Street', min: 93 },
  { id: `a${hex(5)}`, name: 'Spring', min: 8 },
  { id: `a${hex(6)}`, name: 'Cosmos Laundromat', min: 12 },
  { id: `a${hex(7)}`, name: 'Big Buck Bunny', min: 10 },
  { id: `a${hex(8)}`, name: 'Sintel', min: 15 },
  { id: `a${hex(9)}`, name: 'Moth Light', series: 'Detective Moth', s: 2, e: 6, min: 45 },
  // an invented Hebrew title: it must keep its own direction inside its cell
  { id: `a${hex(10)}`, name: 'הגנן הקטן', min: 88 },
]

function rng(seed: number) {
  let s = seed
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
}

/** Local wall-clock text the plugin stores ("2026-12-04 20:12:00"), with the page's clock as the server's. */
const local = (ms: number) => {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

async function fill(page: Page, opts: { people: number; playsPerDay: number }) {
  const now = await page.evaluate(() => Date.now())
  const offset = await page.evaluate(() => -new Date().getTimezoneOffset() * 60)
  const rnd = rng(7)
  const people = Array.from({ length: opts.people }, (_, i) => (i < PEOPLE.length ? PEOPLE[i]! : `${PEOPLE[i % PEOPLE.length]} ${Math.floor(i / PEOPLE.length)}`))
  const plays: (string | null)[][] = []
  for (let d = 0; d < 8; d++) {
    for (let k = 0; k < opts.playsPerDay; k++) {
      const at = now - d * DAY - Math.floor(rnd() * 14 * 60) * MINUTE - 6 * 60 * MINUTE * (d === 0 ? 0 : 1)
      if (at > now - 20 * MINUTE) continue
      const u = Math.floor(rnd() * Math.min(people.length, opts.people)) % people.length
      const item = ITEMS[Math.floor(rnd() * ITEMS.length)]!
      const dev = DEVICES.filter((x) => x.daysAgo < 30)[Math.floor(rnd() * 6)]!
      const share = rnd() < 0.7 ? 1 : 0.1 + rnd() * 0.7
      plays.push([local(at), userId(u), item.id, item.series ? 'Episode' : 'Movie', item.series ? `${item.series} - s0${item.s}e0${item.e} - ${item.name}` : item.name, rnd() < 0.2 ? 'Transcode (v:h264 a:aac)' : 'DirectPlay', dev.app, dev.name, String(Math.round(item.min * 60 * share))])
    }
  }
  // the two sessions playing now have their row already (the plugin writes it 20 s after the start)
  plays.push([local(now - 16 * MINUTE), userId(0), ITEMS[0]!.id, 'Episode', 'Orbital Drift - s01e04 - Salvage Rights', 'DirectPlay', 'Wholphin Web', 'Office PC', String(16 * 60)])
  plays.push([local(now - 8 * MINUTE), userId(1), ITEMS[5]!.id, 'Movie', 'Cosmos Laundromat', 'Transcode (v:h264 a:aac)', 'Wholphin', 'Living room TV', String(8 * 60)])
  plays.sort((a, b) => b[0]!.localeCompare(a[0]!))
  const log: Record<string, unknown>[] = []
  let id = 50_000
  for (let d = 0; d < 8; d++) {
    for (let k = 0; k < Math.max(3, Math.round(opts.playsPerDay / 2)); k++) {
      const at = now - d * DAY - Math.floor(rnd() * 14 * 60) * MINUTE
      if (at > now) continue
      const u = Math.floor(rnd() * people.length)
      log.push({ Id: id++, Type: 'AuthenticationSucceeded', Name: `${people[u]} successfully authenticated`, ShortOverview: 'IP address: 192.0.2.10', Date: new Date(at).toISOString(), UserId: userId(u), Severity: 'Information' })
      log.push({ Id: id++, Type: 'SessionStarted', Name: `${people[u]} is online`, Date: new Date(at).toISOString(), UserId: userId(u), Severity: 'Information' })
    }
    if (d % 2 === 0) log.push({ Id: id++, Type: 'AuthenticationFailed', Name: 'Failed login attempt from guest', ShortOverview: 'IP address: 192.0.2.44', Date: new Date(now - d * DAY - 3 * 3600_000).toISOString(), UserId: '00000000000000000000000000000000', Severity: 'Error' })
  }
  log.push({ Id: id++, Type: 'ScheduledTaskEnded', Name: 'Scan media library completed', ShortOverview: 'All 5 libraries · 3 min', Date: new Date(now - 2.8 * 3600_000).toISOString(), UserId: '00000000000000000000000000000000', Severity: 'Information' })
  log.push({ Id: id++, Type: 'UserPolicyUpdated', Name: 'Changed access for Kids', Date: new Date(now - 30 * 3600_000).toISOString(), UserId: userId(2), Severity: 'Information' })
  log.push({ Id: id++, Type: 'PluginUpdated', Name: 'Invented Subtitles was updated', ShortOverview: 'To 22.0.0.0 · needs a restart', Date: new Date(now - 41 * 3600_000).toISOString(), UserId: '00000000000000000000000000000000', Severity: 'Information' })
  log.sort((a, b) => String(b.Date).localeCompare(String(a.Date)))

  const devices = DEVICES.map((d) => ({ Id: d.id, Name: d.name, AppName: d.app, AppVersion: d.version, LastUserId: userId(d.user), LastUserName: people[d.user], DateLastActivity: new Date(now - d.daysAgo * DAY).toISOString() }))
  const sessions = [
    { Id: 's1', UserId: userId(0), UserName: people[0], DeviceId: 'dev-office', DeviceName: 'Office PC', Client: 'Wholphin Web', IsActive: true, LastActivityDate: new Date(now).toISOString(), NowPlayingItem: { Id: ITEMS[0]!.id, Name: ITEMS[0]!.name, RunTimeTicks: 44 * 60 * TICKS, Type: 'Episode' }, PlayState: { PositionTicks: 16 * 60 * TICKS, PlayMethod: 'DirectPlay' } },
    { Id: 's2', UserId: userId(1), UserName: people[1], DeviceId: 'dev-living', DeviceName: 'Living room TV', Client: 'Wholphin', IsActive: true, LastActivityDate: new Date(now).toISOString(), NowPlayingItem: { Id: ITEMS[5]!.id, Name: ITEMS[5]!.name, RunTimeTicks: 12 * 60 * TICKS, Type: 'Movie' }, PlayState: { PositionTicks: 8 * 60 * TICKS, PlayMethod: 'Transcode' } },
  ]
  await page.routeWebSocket(/\/socket/, (ws) => ws.close())
  await page.route(/\/Users(\?|$)/, (r) => json(r, people.map((Name, i) => ({ Name, Id: userId(i), Policy: {} }))))
  await page.route(/\/Plugins(\?|$)/, (r) => json(r, [{ Name: 'Playback Reporting', Version: '17.0.0.0', Id: PLUGIN_ID, Status: 'Active' }]))
  await page.route(/\/Sessions(\?|$)/, (r) => json(r, sessions))
  await page.route(/\/Devices(\?|$)/, (r) => {
    const u = new URL(r.request().url()).searchParams.get('userId')
    const items = u ? devices.filter((d) => d.LastUserId === u) : devices
    return r.request().method() === 'GET' ? json(r, { Items: items, TotalRecordCount: items.length }) : r.abort()
  })
  await page.route(/\/user_usage_stats\/submit_custom_query/, (r) => {
    const sql = String((r.request().postDataJSON() as { CustomQueryString?: string }).CustomQueryString ?? '')
    if (/localtime/.test(sql)) return json(r, { colums: ['x'], results: [[String(offset)]], message: '' })
    const since = /'([^']+)'/.exec(sql)?.[1] ?? ''
    if (/GROUP BY UserId/.test(sql)) return json(r, { colums: [], results: [], message: '' })
    return json(r, { colums: [], results: plays.filter((p) => p[0]! >= since), message: '' })
  })
  await page.route(/\/System\/ActivityLog\/Entries/, (r) => {
    const u = new URL(r.request().url())
    const start = Number(u.searchParams.get('startIndex') ?? 0)
    const limit = Number(u.searchParams.get('limit') ?? 100)
    const min = u.searchParams.get('minDate')
    const items = min ? log.filter((e) => String(e.Date) >= min) : log
    return json(r, { Items: items.slice(start, start + limit), TotalRecordCount: items.length, StartIndex: start })
  })
  await page.route(/\/Items\?/, (r) => {
    const ids = new URL(r.request().url()).searchParams.getAll('ids').join(',').split(',')
    const found = ITEMS.filter((i) => ids.includes(i.id)).map((i) => ({ Id: i.id, Name: i.name, Type: i.series ? 'Episode' : 'Movie', SeriesName: i.series, ParentIndexNumber: i.s, IndexNumber: i.e, RunTimeTicks: i.min * 60 * TICKS }))
    return found.length || !ids[0] ? json(r, { Items: found, TotalRecordCount: found.length }) : r.fallback()
  })
  await page.reload()
}

const household = (page: Page) => fill(page, { people: 7, playsPerDay: 5 })
const busy = (page: Page) => fill(page, { people: 412, playsPerDay: 90 })

async function logReady(page: Page) {
  await page.locator('[data-admin-log-row]').first().waitFor()
}

export async function activityQuiet(page: Page) {
  await household(page)
  await logReady(page)
}

async function activityBusy(page: Page) {
  await busy(page)
  await logReady(page)
}

async function kindOpen(page: Page) {
  await activityQuiet(page)
  await page.locator('[data-admin-select="kind"]').click()
  await page.locator('[data-admin-select-list] [role="option"]').nth(1).hover()
}

async function columnsOpen(page: Page) {
  await activityQuiet(page)
  await page.locator('[data-admin-columns="activity-log"]').click()
  await page.locator('[data-admin-columns-menu]').waitFor()
}

/** The people filter open: everyone except Guest (a test account). */
async function peopleOpen(page: Page) {
  await activityQuiet(page)
  await page.locator('[data-admin-people="person"]').click()
  const list = page.locator('[data-admin-people-list]')
  await list.locator(`[data-admin-person-toggle="${userId(6)}"]`).uncheck()
  await page.waitForURL(/except=/)
}

/** The people filter open with everyone chosen ("All people" checked). */
async function peopleAll(page: Page) {
  await activityQuiet(page)
  await page.locator('[data-admin-people="person"]').click()
  await page.locator('[data-admin-people-list]').waitFor()
}

/** The people filter open after "All people" was clicked while checked: nobody. */
async function peopleNone(page: Page) {
  await activityQuiet(page)
  await page.locator('[data-admin-people="person"]').click()
  await page.locator('[data-admin-people-all]').uncheck()
  await page.waitForURL(/user=none/)
}

/** The busy server's people filter: a search field over 412 people. */
async function peopleBusy(page: Page) {
  await activityBusy(page)
  await page.locator('[data-admin-people="person"]').click()
  await page.locator('[data-admin-people-list] input[type="search"]').fill('Sa')
}

async function person(page: Page) {
  await household(page)
  // only Sam: untick "All people" (nobody), tick Sam, close
  await page.locator('[data-admin-people="person"]').click()
  const list = page.locator('[data-admin-people-list]')
  await list.locator('[data-admin-people-all]').uncheck()
  await list.locator(`[data-admin-person-toggle="${userId(0)}"]`).check()
  await page.keyboard.press('Escape')
  await page.locator('[data-admin-log="plays"]').waitFor()
}

async function devicesBusy(page: Page) {
  await household(page)
  await page.locator('[data-admin-device]').first().waitFor()
}

async function clean(page: Page) {
  await devicesBusy(page)
  await page.locator('[data-admin-action="clean-devices"]').click()
  await page.locator('[data-admin-clean-devices]').waitFor()
}

async function device(page: Page) {
  await household(page)
  await page.locator('[data-admin-device="dev-living"] a').click()
  await page.locator('[data-admin-panel="recent"] [data-admin-log-row]').first().waitFor()
}

const scene = (name: string, path: string, prepare?: (page: Page) => Promise<void>, fullPage = true): Scene => ({
  name,
  group: 'admin',
  path,
  adminOnly: true,
  servers: ['test'],
  waitFor: 'h1',
  ...(prepare ? { prepare } : {}),
  fullPage,
})

export const adminDevicesScenes: Scene[] = [
  // the test server as it is
  scene('admin-activity', '/admin/activity', logReady),
  scene('admin-devices', '/admin/devices', (p) => p.locator('[data-admin-device]').first().waitFor()),
  // boards P-Activity (drop-down open), P-Activity-busy, P-Activity-person, P-Devices, P-CleanDevices, P-Device
  scene('admin-activity-household', '/admin/activity', activityQuiet),
  scene('admin-activity-kind', '/admin/activity', kindOpen, false),
  scene('admin-activity-columns', '/admin/activity', columnsOpen, false),
  scene('admin-activity-people-all', '/admin/activity', peopleAll, false),
  scene('admin-activity-people', '/admin/activity', peopleOpen, false),
  scene('admin-activity-people-none', '/admin/activity', peopleNone, false),
  scene('admin-activity-people-busy', '/admin/activity', peopleBusy, false),
  scene('admin-activity-busy', '/admin/activity', activityBusy),
  scene('admin-activity-person', '/admin/activity', person),
  scene('admin-devices-household', '/admin/devices', devicesBusy),
  scene('admin-devices-clean', '/admin/devices', clean, false),
  scene('admin-device', '/admin/devices', device),
]
