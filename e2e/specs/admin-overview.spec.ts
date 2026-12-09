// Admin Overview (design D): its panels against the test server (read-only), the charts from Playback Reporting and from the activity log (mocked), filters, the busy Now playing list, then every button with MOCKED answers (each sends exactly its request after a confirmation and nothing after Cancel), plus one real, harmless task run.
import type { Page } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'

/** Chooses an option of an admin drop-down (our own list, not a native select): open it, click the option. */
async function pick(page: Page, name: string, option: string | RegExp) {
  await page.getByRole('combobox', { name }).click()
  await page.getByRole('listbox', { name }).getByRole('option', { name: option }).click()
}

/** Opens the people filter, does something in it, closes it with Escape. */
async function people(page: Page, act: (list: ReturnType<Page['locator']>) => Promise<void>) {
  await page.locator('[data-admin-people="person"]').click()
  const list = page.locator('[data-admin-people-list]')
  await act(list)
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
}

const TICKS = 10_000_000
const REMOTE = { SupportsRemoteControl: true, SupportedCommands: ['DisplayMessage'] }

const tasks = [
  { Name: 'Mock Scan', State: 'Running', CurrentProgressPercentage: 42, Id: 'mock-scan', Key: 'MockScan', Category: 'Library', IsHidden: false },
  { Name: 'Mock Idle', State: 'Idle', Id: 'mock-idle', Key: 'MockIdle', Category: 'Maintenance', IsHidden: false },
]

/** The sessions of the mocked server: a transcoding one, this browser's own, one that cannot be controlled, and an idle one. */
const sessions = (ownDeviceId: string) => [
  {
    Id: 'mock-s1',
    UserId: 'a0000000000000000000000000000002',
    UserName: 'Mock Dana',
    Client: 'Mock Client',
    DeviceName: 'Mock TV',
    DeviceId: 'mock-device-1',
    ...REMOTE,
    NowPlayingItem: { Id: 'mock-i2', Type: 'Movie', Name: 'Mock Film', ProductionYear: 2015, RunTimeTicks: 730 * TICKS },
    PlayState: { PositionTicks: 524 * TICKS, PlayMethod: 'Transcode', IsPaused: false },
    TranscodingInfo: {
      VideoCodec: 'h264',
      AudioCodec: 'aac',
      IsVideoDirect: false,
      IsAudioDirect: true,
      Height: 1080,
      CompletionPercentage: 86,
      TranscodeReasons: ['VideoCodecNotSupported', 'ContainerNotSupported'],
    },
  },
  {
    Id: 'mock-own',
    UserId: 'a0000000000000000000000000000009',
    UserName: 'Mock Self',
    Client: 'Wholphin Web',
    DeviceName: 'This browser',
    DeviceId: ownDeviceId,
    ...REMOTE,
    NowPlayingItem: { Id: 'mock-i9', Type: 'Movie', Name: 'Own Film', RunTimeTicks: 600 * TICKS },
    PlayState: { PositionTicks: 60 * TICKS, PlayMethod: 'DirectPlay', IsPaused: true },
  },
  {
    Id: 'mock-nocontrol',
    UserId: 'a0000000000000000000000000000008',
    UserName: 'Mock Guest',
    Client: 'Mock Box',
    DeviceName: 'Mock Stick',
    DeviceId: 'mock-device-8',
    SupportsRemoteControl: false,
    NowPlayingItem: { Id: 'mock-i8', Type: 'Movie', Name: 'Locked Film', RunTimeTicks: 600 * TICKS },
    PlayState: { PositionTicks: 60 * TICKS, PlayMethod: 'DirectPlay', IsPaused: false },
  },
  {
    Id: 'mock-idle',
    UserId: 'a0000000000000000000000000000003',
    UserName: 'Mock Alex',
    Client: 'Mock Browser',
    DeviceName: 'Mock PC',
    DeviceId: 'mock-device-3',
    ...REMOTE,
    LastActivityDate: new Date().toISOString(),
  },
]

const PLUGIN_ID = '5c53438191a343cb907a35aa02eb9d2c'
const DAY = 86_400_000
const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
const LIB_MOVIES = 'f0000000000000000000000000000001'
const LIB_SHOWS = 'f0000000000000000000000000000002'
const USER_A = 'c0000000000000000000000000000001'
const USER_B = 'c0000000000000000000000000000002'

const activity = {
  Items: [
    { Id: 999005, Name: 'Failed login attempt from mockguest', Type: 'AuthenticationFailed', Date: ago(60_000), Severity: 'Error', UserId: '00000000000000000000000000000000' },
    { Id: 999004, Name: 'Mock A signed in', Type: 'AuthenticationSucceeded', Date: ago(2 * 60_000), Severity: 'Information', UserId: USER_A },
    { Id: 999003, Name: 'Mock A is playing', Type: 'VideoPlayback', Date: ago(3 * 60_000), Severity: 'Information', UserId: USER_A, ItemId: 'a0000000000000000000000000000001' },
    { Id: 999002, Name: 'Mock B is playing', Type: 'VideoPlayback', Date: ago(DAY), Severity: 'Information', UserId: USER_B, ItemId: 'b0000000000000000000000000000001' },
    { Id: 999001, Name: 'Mock B is playing', Type: 'VideoPlayback', Date: ago(2 * DAY), Severity: 'Information', UserId: USER_B, ItemId: 'b0000000000000000000000000000002' },
  ],
  TotalRecordCount: 5,
  StartIndex: 0,
}

/** Playback Reporting rows (server-local time; the mocked offset is 0): A watched a movie twice in Wholphin, B a show in Wholphin Web, transcoded. */
const pluginRows = () => {
  const stamp = (ms: number) => new Date(Date.now() - ms).toISOString().slice(0, 19).replace('T', ' ')
  return [
    [stamp(2 * DAY), USER_B, 'b0000000000000000000000000000002', 'Wholphin Web', 'Transcode (v:h264 a:aac)', '1800'],
    [stamp(DAY), USER_A, 'a0000000000000000000000000000002', 'Wholphin', 'DirectPlay', '600'],
    [stamp(3 * 60_000), USER_A, 'a0000000000000000000000000000001', 'Wholphin', 'DirectPlay', '1200'],
  ]
}

interface Call {
  method: string
  url: string
  body: unknown
}

/**
 * Keeps the socket down (so polling asks over HTTP), answers the live reads with mocks and answers EVERY other
 * non-GET request itself with 204, recording it: nothing a test clicks can reach the network (restart and shutdown
 * included). Returns the recorded calls; `calls.length = 0` forgets the ones made while the page loaded.
 */
async function mockServer(page: Page, ownDeviceId: string): Promise<Call[]> {
  const calls: Call[] = []
  // registered first, so it runs last: the GET mocks below take their own requests before it
  await page.route(/.*/, async (route) => {
    const r = route.request()
    if (/^(GET|OPTIONS|HEAD)$/.test(r.method())) return route.fallback()
    let body: unknown = null
    try {
      body = r.postDataJSON()
    } catch {
      body = r.postData()
    }
    calls.push({ method: r.method(), url: new URL(r.url()).pathname, body })
    return route.fulfill({ status: 204, body: '' })
  })
  await page.routeWebSocket(/\/socket/, (ws) => ws.close())
  await page.route(/\/ScheduledTasks(\?|$)/, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: tasks }) : r.fallback()))
  await page.route(/\/Sessions(\?|$)/, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: sessions(ownDeviceId) }) : r.fallback()))
  await page.route(/\/System\/ActivityLog\/Entries/, (r) => r.fulfill({ json: activity }))
  return calls
}

/**
 * Answers the chart reads: the plugin list (with or without Playback Reporting), its SQL endpoint (recording every
 * statement), two libraries (an item id starting with "a" is a movie, "b" a show), two people. Returns the statements.
 */
async function mockCharts(page: Page, plugin: boolean): Promise<string[]> {
  const statements: string[] = []
  await page.route(/\/Plugins(\?|$)/, (r) => r.fulfill({ json: plugin ? [{ Name: 'Playback Reporting', Version: '17.0.0.0', Id: PLUGIN_ID, Status: 'Active' }] : [] }))
  await page.route(/\/System\/Configuration\/playback_reporting/, (r) => r.fulfill({ json: { MaxDataAge: 3 } }))
  await page.route(/\/user_usage_stats\/submit_custom_query/, (r) => {
    const sql = String((r.request().postDataJSON() as { CustomQueryString?: string }).CustomQueryString ?? '')
    statements.push(sql)
    return r.fulfill({ json: { colums: [], results: /localtime/.test(sql) ? [['0']] : pluginRows(), message: '' } })
  })
  await page.route(/\/Library\/VirtualFolders(\?|$)/, (r) =>
    r.fulfill({ json: [{ Name: 'Mock Movies', ItemId: LIB_MOVIES, CollectionType: 'movies' }, { Name: 'Mock Shows', ItemId: LIB_SHOWS, CollectionType: 'tvshows' }] }),
  )
  await page.route(/\/Users(\?|$)/, (r) => r.fulfill({ json: [{ Name: 'Mock A', Id: USER_A }, { Name: 'Mock B', Id: USER_B }] }))
  await page.route(/\/Items\?/, (r) => {
    const u = new URL(r.request().url())
    const parent = u.searchParams.get('parentId')
    const ids = u.searchParams.getAll('ids').join(',').split(',').filter(Boolean)
    if (!parent || ids.length === 0) return r.fallback()
    const prefix = parent === LIB_MOVIES ? 'a' : parent === LIB_SHOWS ? 'b' : '-'
    const found = ids.filter((id) => id.startsWith(prefix))
    return r.fulfill({ json: { Items: found.map((Id) => ({ Id })), TotalRecordCount: found.length } })
  })
  return statements
}

/** The calls to the admin endpoints (the app's own posts, such as its capabilities, are not what is checked). */
const adminCalls = (calls: Call[]) =>
  calls.filter((c) => /ScheduledTasks|Library\/Refresh|\/Sessions\/[^/]+\/(Playing|Message)|System\/(Restart|Shutdown)/.test(c.url)).map((c) => `${c.method} ${c.url}`)

/** Opens /admin once for real to learn this browser's device id, then again with the server mocked. */
async function openMocked(page: Page, app: { goto: (p: string) => Promise<void> }) {
  await app.goto('/admin')
  const own = await page.evaluate(() => localStorage.getItem('wholphin.deviceId') ?? '')
  const calls = await mockServer(page, own)
  await app.goto('/admin')
  await expect(page.locator('[data-admin-session="mock-s1"]')).toBeVisible()
  calls.length = 0
  return calls
}

test.describe('Overview, read-only against the seeded server', () => {
  test('shows its heading, filters, tiles and every panel', { tag: [TAG.admin] }, async ({ app }) => {
    await app.goto('/admin')
    const root = app.pageRoot
    await expect(root.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible()
    for (const name of ['Plays by library', 'When people watch', 'Plays per day', 'Plays by app', 'Now playing', 'Sign-ins', 'Disks', 'Running tasks']) {
      await expect(root.getByRole('heading', { level: 2, name })).toBeVisible()
    }
    // the four tiles: three links to their panels, and the attention tile that opens its list
    const tiles = root.getByRole('navigation', { name: 'Server at a glance' })
    await expect(tiles.getByRole('link')).toHaveCount(3)
    await expect(tiles.getByRole('button')).toHaveCount(1)
    // the filters
    await expect(root.getByRole('combobox', { name: 'Period' })).toBeVisible()
    await expect(root.getByRole('combobox', { name: 'Library' })).toBeVisible()
    await expect(root.locator('[data-admin-people="person"]')).toHaveText('All people')
    await expect(root.locator('[data-admin-panel="per-day"] svg')).toBeVisible()
    await expect(root.getByRole('alert')).toHaveCount(0)
    await expect(root.locator('[data-admin-quick-actions]').getByRole('button', { name: 'Scan all libraries' })).toBeVisible()
    await expect(root.locator('[data-admin-action="addUser"]')).toBeVisible()
    await expect(root.locator('[data-admin-action="customise"]')).toBeVisible()
    await expect(root.getByRole('heading', { level: 2, name: 'Disks' })).toBeVisible()
    await expect(root.locator('[data-admin-disk]').first()).toBeVisible()
  })

  test('draws no backdrop picture on admin pages, and does on Home', { tag: [TAG.admin] }, async ({ app, page }) => {
    await app.goto('/admin')
    await expect(page.locator('[data-shell-backdrop]')).toHaveCount(0)
    await app.goto('/')
    await expect(page.locator('[data-shell-backdrop]')).toHaveCount(1)
  })
})

test.describe('Overview with mocked live data', () => {
  test('running task, transcoding session with two-layer bar and reasons, idle line, attention list', { tag: [TAG.admin] }, async ({ page, app }) => {
    await openMocked(page, app)
    const root = app.pageRoot

    const task = root.locator('[data-admin-task="mock-scan"]')
    await expect(task).toContainText('Mock Scan')
    await expect(task.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '42')
    await expect(root.locator('[data-admin-task="mock-idle"]')).toHaveCount(0)

    const session = root.locator('[data-admin-session="mock-s1"]')
    await expect(session).toContainText('Mock Dana')
    await expect(session.locator('[data-tip="Mock Client · Mock TV"]')).toHaveCount(1)
    await expect(session).toContainText('Mock Film')
    await expect(session.getByText('Transcoding', { exact: true })).toBeVisible()
    const bar = session.getByRole('progressbar')
    await expect(bar).toHaveAttribute('aria-valuenow', String(Math.round((524 / 730) * 100)))
    // the yellow layer under the viewer's position: two filled layers inside the bar
    await expect(bar.locator('i')).toHaveCount(2)
    const widths = await bar.locator('i').evaluateAll((els) => els.map((e) => (e as HTMLElement).style.inlineSize))
    expect(widths).toContain('86%')
    // the converted parts after "Transcoding"; the reasons panel opens on a click (or hover, or keyboard focus)
    await expect(session).toContainText('Transcoding · Video, File format')
    await expect(session.getByRole('region', { name: 'Why it is converted' })).toHaveCount(0)
    await session.locator('[data-admin-transcode]').click()
    const table = session.getByRole('region', { name: 'Why it is converted' })
    await expect(table.getByRole('row')).toHaveCount(3) // header + two reasons
    await expect(table).toContainText('The device cannot play this video codec.')
    await expect(table).toContainText('The device cannot play this file format.')
    // the title links to the item's page
    await expect(session.getByRole('link', { name: 'Open Mock Film' })).toHaveAttribute('href', '/item/mock-i2')

    // the tiles count the mocked sessions and tasks
    await expect(root.locator('[data-admin-figure="streams"]')).toContainText('3')
    await expect(root.locator('[data-admin-figure="streams"]')).toContainText('1 transcoding')
    await expect(root.locator('[data-admin-figure="tasks"]')).toContainText('Mock Scan at 42%')

    const idle = root.locator('[data-admin-idle-session="mock-idle"]')
    // the names sit in direction isolates (invisible): compare without them
    await expect.poll(async () => (await idle.textContent())?.replace(/[\u2066-\u2069]/g, '')).toContain('Mock Alex is signed in, idle · Mock Browser · Mock PC')
    await expect(idle.getByRole('button')).toHaveCount(1)

    // the attention tile opens the list; the failed sign-in is in it
    await root.locator('[data-admin-figure="attention"]').click()
    const signIns = page.locator('[data-admin-attention-dialog] [data-admin-attention="signins"]')
    await expect(signIns).toContainText('1 failed sign-in in 7 days')
    await expect(signIns).toContainText('Last: Failed login attempt from mockguest')
    await page.getByRole('dialog').locator('[data-admin-dialog-buttons]').getByRole('button', { name: 'Close' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    // every tile leads somewhere: the streams tile reaches Now playing and outlines it for a moment
    await root.locator('[data-admin-figure="streams"]').click()
    await expect(root.locator('[data-admin-panel][data-admin-flash], [data-admin-flash]').first()).toBeAttached()
    await expect(page.locator('[data-admin-flash]')).toHaveCount(0, { timeout: 4000 })
  })

  test('reasons panel: opens after a short hover and on keyboard focus, Escape closes it', { tag: [TAG.admin] }, async ({ page, app }) => {
    await openMocked(page, app)
    const session = app.pageRoot.locator('[data-admin-session="mock-s1"]')
    const button = session.locator('[data-admin-transcode]')
    const panel = session.locator('[data-admin-reasons]')

    await button.hover()
    await expect(panel).toBeVisible() // after the 0.3 s hover intent
    await page.mouse.move(0, 0)
    await expect(panel).toHaveCount(0)

    // keyboard: focus by Tab from the item link before it
    await session.getByRole('link', { name: 'Open Mock Film' }).focus()
    await page.keyboard.press('Tab')
    await expect(button).toBeFocused()
    await expect(panel).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    // Escape closed the panel only: still on the admin page
    await expect(page).toHaveURL(/\/admin$/)
  })

  test('Stop on a task: Cancel sends nothing, confirming sends exactly one DELETE', { tag: [TAG.admin] }, async ({ page, app }) => {
    const calls = await openMocked(page, app)
    const stop = app.pageRoot.locator('[data-admin-task="mock-scan"]').getByRole('button', { name: /Stop/ })

    await stop.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Stop this task?')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)
    expect(adminCalls(calls)).toEqual([])

    await stop.click()
    await page.getByRole('dialog').getByRole('button', { name: 'Stop task' }).click()
    await expect.poll(() => adminCalls(calls)).toEqual(['DELETE /ScheduledTasks/Running/mock-scan'])
  })

  test('Scan all libraries: Cancel sends nothing, confirming sends exactly POST /Library/Refresh', { tag: [TAG.admin] }, async ({ page, app }) => {
    const calls = await openMocked(page, app)
    const scan = app.pageRoot.locator('[data-admin-action="scan"]')

    await scan.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Scan all libraries?')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)
    expect(adminCalls(calls)).toEqual([])

    await scan.click()
    await page.getByRole('dialog').getByRole('button', { name: 'Scan', exact: true }).click()
    await expect.poll(() => adminCalls(calls)).toEqual(['POST /Library/Refresh'])
  })

  test('Add user opens the Users page with the Add a user dialog, and sends nothing', { tag: [TAG.admin] }, async ({ page, app }) => {
    const calls = await openMocked(page, app)
    await app.pageRoot.locator('[data-admin-action="addUser"]').click()
    await expect(page).toHaveURL(/\/admin\/users\?add=1/)
    await expect(page.locator('[data-admin-add-user]')).toBeVisible()
    // the Users page reads "Last watched" with read-only SELECTs (a POST to the plugin); nothing else may go out
    const sqlRead = (c: Call) => c.url === '/user_usage_stats/submit_custom_query' && /^SELECT\s/.test(String((c.body as { CustomQueryString?: string } | null)?.CustomQueryString ?? ''))
    expect(calls.filter((c) => !sqlRead(c))).toEqual([])
  })

  test('Restart in the banner: Cancel sends nothing, confirming sends one POST and the banner shows it is restarting', { tag: [TAG.admin] }, async ({ page, app }) => {
    const calls = await openMocked(page, app)
    // the server says a restart is pending (the real answer, with the flag set), from now on
    await page.route(/\/System\/Info(\?|$)/, async (route) => {
      const res = await route.fetch()
      const json = (await res.json()) as Record<string, unknown>
      await route.fulfill({ response: res, json: { ...json, HasPendingRestart: true } })
    })
    await app.goto('/admin')
    const restart = page.locator('[data-admin-restart-button]')

    await restart.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Restart the server?')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)
    expect(adminCalls(calls)).toEqual([])

    await restart.click()
    await page.getByRole('dialog').getByRole('button', { name: 'Restart' }).click()
    await expect.poll(() => adminCalls(calls)).toEqual(['POST /System/Restart'])
    await expect(page.locator('[data-admin-restart-banner]')).toContainText('Restarting…')
    await expect(restart).toHaveCount(0)
  })

  test('quick actions: customise adds Restart and Shut down, the choice survives a reload, shutdown asks first', { tag: [TAG.admin] }, async ({ page, app }) => {
    const calls = await openMocked(page, app)
    const row = app.pageRoot.locator('[data-admin-quick-actions]')
    await expect(row.locator('[data-admin-action]')).toHaveCount(3) // Scan all libraries, Add user, Customise

    await row.locator('[data-admin-action="customise"]').click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('checkbox', { name: 'Restart server' }).check()
    await dialog.getByRole('checkbox', { name: 'Shut down server' }).check()
    await dialog.getByRole('checkbox', { name: 'Add user' }).uncheck()
    await dialog.locator('[data-admin-quick-save]').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(row.locator('[data-admin-action]')).toHaveCount(4)
    await expect(row.locator('[data-admin-action="addUser"]')).toHaveCount(0)

    await page.reload()
    await expect(row.locator('[data-admin-action="shutdown"]')).toBeVisible()
    await expect(row.locator('[data-admin-action="restart"]')).toBeVisible()
    await expect(row.locator('[data-admin-action="addUser"]')).toHaveCount(0)
    // the order is the saved one: Scan, Restart, Shut down, Customise
    const order = await row.locator('[data-admin-action]').evaluateAll((els) => els.map((e) => e.getAttribute('data-admin-action')))
    expect(order).toEqual(['scan', 'restart', 'shutdown', 'customise'])

    calls.length = 0
    await row.locator('[data-admin-action="shutdown"]').click()
    const asking = page.getByRole('dialog')
    // a danger dialog starts on Cancel; it says that this panel cannot start the server again
    await expect(asking.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await expect(asking).toContainText('stays off until')
    await asking.getByRole('button', { name: 'Cancel' }).click()
    expect(adminCalls(calls)).toEqual([])

    await row.locator('[data-admin-action="shutdown"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Shut down', exact: true }).click()
    await expect.poll(() => adminCalls(calls)).toEqual(['POST /System/Shutdown'])
    await expect(page.locator('[data-admin-restart-banner]')).toContainText('Shutting down…')
  })

  test('session buttons: Pause, Stop (asks first) and Message each send their one request; unsupported and own sessions are limited', { tag: [TAG.admin] }, async ({ page, app }) => {
    const calls = await openMocked(page, app)
    const root = app.pageRoot
    const dana = root.locator('[data-admin-session="mock-s1"]')

    await dana.locator('[data-admin-session-action="pause"]').click()
    await expect.poll(() => adminCalls(calls)).toEqual(['POST /Sessions/mock-s1/Playing/Pause'])

    calls.length = 0
    await dana.locator('[data-admin-session-action="stop"]').click()
    await expect(page.getByRole('dialog')).toContainText('Stop Mock Dana’s playback?')
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    expect(adminCalls(calls)).toEqual([])
    await dana.locator('[data-admin-session-action="stop"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Stop playback' }).click()
    await expect.poll(() => adminCalls(calls)).toEqual(['POST /Sessions/mock-s1/Playing/Stop'])

    calls.length = 0
    await dana.locator('[data-admin-session-action="message"]').click()
    const dialog = page.getByRole('dialog')
    const send = dialog.locator('[data-admin-message-send]')
    await expect(send).toHaveAttribute('aria-disabled', 'true')
    await dialog.getByRole('textbox').fill('x'.repeat(600))
    await expect(dialog.getByRole('textbox')).toHaveValue('x'.repeat(500))
    await dialog.getByRole('textbox').fill('Dinner is ready')
    await send.click()
    await expect.poll(() => adminCalls(calls)).toEqual(['POST /Sessions/mock-s1/Message'])
    expect(calls[0]?.body).toMatchObject({ Text: 'Dinner is ready' })

    // the own session: only Message (and the button there says Resume, not Pause, when it is paused: it has neither)
    const own = root.locator('[data-admin-session="mock-own"]')
    await expect(own.locator('[data-admin-session-action]')).toHaveCount(1)
    await expect(own.locator('[data-admin-session-action="message"]')).toBeVisible()

    // a session that does not take remote control: Pause and Stop are disabled, Message too
    const locked = root.locator('[data-admin-session="mock-nocontrol"]')
    for (const action of ['pause', 'stop', 'message']) {
      await expect(locked.locator(`[data-admin-session-action="${action}"]`)).toHaveAttribute('aria-disabled', 'true')
    }
  })
})

test.describe('Charts', () => {
  test('with Playback Reporting: only read-only SELECTs reach its SQL endpoint, and every chart is fed', { tag: [TAG.admin] }, async ({ page, app }) => {
    await app.goto('/admin')
    const own = await page.evaluate(() => localStorage.getItem('wholphin.deviceId') ?? '')
    await mockServer(page, own)
    const statements = await mockCharts(page, true)
    await app.goto('/admin')
    const root = app.pageRoot
    await expect(root.locator('[data-admin-page]')).toHaveAttribute('data-stats-source', 'plugin')
    await expect(root.locator('[data-admin-figure="plays"] [data-tile-number]')).toHaveText('3')
    // libraries from the item lookups, split by play method
    await expect(root.locator(`[data-admin-library-bar="${LIB_MOVIES.toLowerCase()}"]`)).toHaveAttribute('aria-label', 'Mock Movies: 2 plays, 0 transcoded')
    await expect(root.locator(`[data-admin-library-bar="${LIB_SHOWS.toLowerCase()}"]`)).toHaveAttribute('aria-label', 'Mock Shows: 1 plays, 1 transcoded')
    // apps with their shares
    await expect(root.locator('[data-admin-app="Wholphin"]')).toContainText('67%')
    await expect(root.locator('[data-admin-app="Wholphin Web"]')).toContainText('33%')
    expect(statements.length).toBeGreaterThanOrEqual(2)

    // the numbers behind the charts: hover a dot of the hour grid (plays and time watched), arrows move it, Escape hides it
    const hours = root.locator('[data-admin-chart="hours"]')
    await hours.locator('circle').first().hover()
    const tip = hours.locator('[data-admin-chart-tip]')
    await expect(tip).toContainText(/1 play/)
    await expect(tip).toContainText('watched')
    await page.mouse.move(0, 0)
    await expect(tip).toHaveCount(0)
    await hours.focus()
    await page.keyboard.press('ArrowLeft')
    // hours as the app's clock writes them: 12-hour in English
    await expect(tip).toContainText(/\d{1,2} [AP]M–\d{1,2} [AP]M/)
    await page.keyboard.press('Escape')
    await expect(tip).toHaveCount(0)
    await expect(root.locator('[data-admin-size-legend]')).toContainText('1 play')
    // plays per day, the apps and the libraries answer the same way
    const perDay = root.locator('[data-admin-chart="per-day"]')
    await perDay.hover({ position: { x: 10, y: 60 } })
    await expect(perDay.locator('[data-admin-chart-tip]')).toContainText(/\d+ plays?/)
    await root.locator('[data-admin-app="Wholphin"]').hover()
    await expect(root.locator('[data-admin-chart="apps"] [data-admin-chart-tip]')).toContainText('2 plays · 67% of plays')
    await root.locator(`[data-admin-library-bar="${LIB_SHOWS.toLowerCase()}"]`).hover()
    await expect(root.locator('[data-admin-panel="libraries"] [data-admin-chart-tip]')).toContainText('1 play · 0 direct · 1 transcoded')
    for (const sql of statements) {
      expect(sql).toMatch(/^SELECT\s/)
      expect(sql).not.toMatch(/;|--|\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|ATTACH|PRAGMA)\b/i)
    }
  })

  test('without the plugin: plays from the activity log, no SQL, quiet notes where a chart needs the plugin', { tag: [TAG.admin] }, async ({ page, app }) => {
    await app.goto('/admin')
    const own = await page.evaluate(() => localStorage.getItem('wholphin.deviceId') ?? '')
    await mockServer(page, own)
    const statements = await mockCharts(page, false)
    await app.goto('/admin')
    const root = app.pageRoot
    await expect(root.locator('[data-admin-page]')).toHaveAttribute('data-stats-source', 'core')
    await expect(root.locator('[data-admin-figure="plays"] [data-tile-number]')).toHaveText('3')
    await expect(root.locator('[data-admin-panel="apps"]')).toContainText('Needs the Playback Reporting plugin.')
    await expect(root.locator('[data-admin-panel="libraries"]')).toContainText('Direct and transcoded need the Playback Reporting plugin.')
    await expect(root.locator('[data-admin-panel="hours"]')).toContainText('Plays started')
    // without the plugin the hour tip has plays only
    const hours = root.locator('[data-admin-chart="hours"]')
    await hours.locator('circle').first().hover()
    await expect(hours.locator('[data-admin-chart-tip]')).toContainText(/1 play/)
    await expect(hours.locator('[data-admin-chart-tip]')).not.toContainText('watched')
    await expect(root.locator('[data-admin-panel="sign-ins"]')).toContainText('1 failed')
    expect(statements).toEqual([])
  })

  test('filters: a person and a library narrow the plays, live in the address and survive a reload', { tag: [TAG.admin] }, async ({ page, app }) => {
    await app.goto('/admin')
    const own = await page.evaluate(() => localStorage.getItem('wholphin.deviceId') ?? '')
    await mockServer(page, own)
    await mockCharts(page, true)
    await app.goto('/admin')
    const root = app.pageRoot
    const plays = root.locator('[data-admin-figure="plays"] [data-tile-number]')
    await expect(plays).toHaveText('3')
    // only Mock A: untick "All people" (nobody), then tick them
    await people(page, async (list) => {
      await list.locator('[data-admin-people-all]').uncheck()
      await list.locator(`[data-admin-person-toggle="${USER_A}"]`).check()
    })
    await expect(plays).toHaveText('2')
    await expect(page).toHaveURL(new RegExp(`person=${USER_A}`))
    await pick(page, 'Library', 'Mock Shows')
    await expect(plays).toHaveText('0')
    // everyone except Mock A: the address says so
    await people(page, async (list) => {
      await list.locator('[data-admin-people-all]').check()
      await list.locator(`[data-admin-person-toggle="${USER_A}"]`).uncheck()
    })
    await expect(page).toHaveURL(new RegExp(`(person=${USER_B}|except=${USER_A})`))
    await expect(plays).toHaveText('1')
    await people(page, async (list) => list.locator('[data-admin-people-all]').check())
    await expect(plays).toHaveText('1')
    await expect(root.locator('[data-admin-people="person"]')).toHaveText('All people')
    await pick(page, 'Period', /^Last 7 days/)
    await expect(page).toHaveURL(/days=7/)
    await page.reload()
    await expect(root.getByRole('combobox', { name: 'Library' })).toHaveText('Mock Shows')
    await expect(root.getByRole('combobox', { name: 'Period' })).toHaveText(/^Last 7 days/)
    await expect(plays).toHaveText('1')
  })
})

test.describe('Now playing on a busy server', () => {
  test('from six streams: a summary, compact rows with transcoding first, buttons on keyboard focus', { tag: [TAG.admin] }, async ({ page, app }) => {
    await app.goto('/admin')
    const own = await page.evaluate(() => localStorage.getItem('wholphin.deviceId') ?? '')
    const calls = await mockServer(page, own)
    const many = Array.from({ length: 8 }, (_, i) => ({
      Id: `mock-b${i}`,
      UserId: `a00000000000000000000000000001${i}0`,
      UserName: `Mock ${i}`,
      Client: 'Mock Client',
      DeviceName: 'Mock TV',
      DeviceId: `mock-bd${i}`,
      ...REMOTE,
      NowPlayingItem: { Id: `mock-bi${i}`, Type: 'Movie', Name: `Busy Film ${i}`, RunTimeTicks: 600 * TICKS },
      PlayState: { PositionTicks: 60 * TICKS, PlayMethod: i === 5 ? 'Transcode' : 'DirectPlay', IsPaused: i === 0 },
    }))
    await page.route(/\/Sessions(\?|$)/, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: many }) : r.fallback()))
    await app.goto('/admin')
    const root = app.pageRoot
    await expect(root.locator('[data-admin-now-summary]')).toContainText('8 streams')
    await expect(root.locator('[data-admin-now-summary]')).toContainText('1 transcoding')
    await expect(root.locator('[data-admin-now-summary]')).toContainText('1 paused')
    const rows = root.locator('[data-admin-now-list] [data-admin-session]')
    await expect(rows).toHaveCount(8)
    // transcoding first, paused last
    await expect(rows.first()).toHaveAttribute('data-admin-session', 'mock-b5')
    await expect(rows.last()).toHaveAttribute('data-admin-session', 'mock-b0')
    // the buttons are hidden until the row has focus or the pointer; Tab from the title reaches them
    const first = rows.first()
    const pause = first.locator('[data-admin-session-action="pause"]')
    const buttons = first.getByRole('group')
    await expect(buttons).toHaveCSS('opacity', '0')
    await first.getByRole('link').focus()
    await expect(buttons).toHaveCSS('opacity', '1')
    await page.keyboard.press('Tab')
    await expect(pause).toBeFocused()
    calls.length = 0
    await first.locator('[data-admin-session-action="stop"]').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Stop playback' }).click()
    await expect.poll(() => adminCalls(calls)).toEqual(['POST /Sessions/mock-b5/Playing/Stop'])
  })
})

test.describe('One real task run on the throwaway server', () => {
  test('Clean Log Directory: start it through the API, stop it in the page if it is still running', { tag: [TAG.admin] }, async ({ page, app, adminApi, guard }) => {
    guard.allow(/ScheduledTasks\/Running/, 'the task may have finished between the page showing it and the Stop click')
    const all = await adminApi.request<{ Id: string; Name: string; State: string }[]>('GET', '/ScheduledTasks')
    const task = all.find((t) => /clean log/i.test(t.Name))
    test.skip(!task, 'the test server has no "Clean Log Directory" task')
    if (!task) return
    await adminApi.request('POST', `/ScheduledTasks/Running/${task.Id}`)
    await app.goto('/admin')
    const row = app.pageRoot.locator(`[data-admin-task="${task.Id}"]`)
    // a log clean-up can end in milliseconds: when the row never shows, the run finished by itself
    const visible = await row.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false)
    if (visible) {
      const stopped = page.waitForRequest((r) => r.method() === 'DELETE' && r.url().includes(`/ScheduledTasks/Running/${task.Id}`))
      await row.getByRole('button', { name: /Stop/ }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Stop task' }).click()
      await stopped
    }
    await expect
      .poll(async () => (await adminApi.request<{ Id: string; State: string }[]>('GET', '/ScheduledTasks')).find((t) => t.Id === task.Id)?.State, { timeout: 15_000 })
      .toBe('Idle')
  })
})
