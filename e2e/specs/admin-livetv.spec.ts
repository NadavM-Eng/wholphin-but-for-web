// Admin Live TV against the admin test server (its one M3U tuner and one XMLTV guide are fixtures): the page reads them, recording settings are saved for real and restored, a tuner that points at nothing is refused by the server and nothing is kept; adding tuners and providers, Schedules Direct, removing, channel mapping, the guide refresh and the "not set up" state are answered in the browser. Never recordings or timers.
import type { Page, Route } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'

interface LiveTvConfig {
  GuideDays?: number | null
  PrePaddingSeconds?: number
  TunerHosts?: { Id: string; FriendlyName?: string; Url?: string }[]
  ListingProviders?: { Id: string; ChannelMappings?: { Name: string; Value: string }[] }[]
}

/** Opens /admin/livetv while the subject is still unshipped: the browser gets subjects.ts with Live TV shipped. */
async function shipLiveTv(page: Page) {
  await page.route('**/src/features/admin/shell/subjects.ts**', async (route) => {
    const res = await route.fetch()
    await route.fulfill({ response: res, body: (await res.text()).replace(/(id:\s*["']livetv["'][^}]*shipped:\s*)false/, '$1true') })
  })
}

const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

/** Records every Live TV write and timer/recording call; writes are answered here, so the server never changes. */
async function answerWrites(page: Page) {
  const calls: { method: string; path: string; query: URLSearchParams; body: unknown }[] = []
  const record = (route: Route) => {
    const r = route.request()
    const u = new URL(r.url())
    calls.push({ method: r.method(), path: u.pathname, query: u.searchParams, body: r.postData() ? JSON.parse(r.postData() as string) : null })
  }
  await page.route(/\/LiveTv\/(TunerHosts|ListingProviders)(\?|$)/, async (route) => {
    record(route)
    if (route.request().method() === 'DELETE') return route.fulfill({ status: 204, body: '' })
    return json(route, { ...(JSON.parse(route.request().postData() ?? '{}') as object), Id: 'wholphin-e2e-new' })
  })
  await page.route(/\/System\/Configuration\/livetv$/, (route) => {
    if (route.request().method() === 'GET') return route.fallback()
    record(route)
    return route.fulfill({ status: 204, body: '' })
  })
  await page.route(/\/ScheduledTasks\/Running\//, (route) => {
    record(route)
    return route.fulfill({ status: 204, body: '' })
  })
  return calls
}

test.describe('Live TV', () => {
  test.beforeEach(async ({ page }) => {
    await shipLiveTv(page)
    // anything that records must never be sent
    await page.route(/\/LiveTv\/(Timers|SeriesTimers|Recordings)/, (route) => (route.request().method() === 'GET' ? route.fallback() : route.abort()))
  })

  test('reads the test server: its tuner online with its channels, its guide with every channel mapped', { tag: [TAG.admin] }, async ({ app, adminApi }) => {
    const config = (await adminApi.request<LiveTvConfig>('GET', '/System/Configuration/livetv')) as LiveTvConfig
    const tuner = config.TunerHosts?.[0]
    expect(tuner, 'the admin test server has one M3U tuner as a fixture').toBeTruthy()
    await app.goto('/admin/livetv')
    const root = app.pageRoot
    await expect(root.getByRole('heading', { level: 1, name: 'Live TV' })).toBeVisible()
    await expect(root.locator('[data-admin-figure="tuners"]')).toContainText(String(config.TunerHosts?.length))
    const row = root.locator(`[data-admin-livetv-tuner="${tuner?.Id}"]`)
    await expect(row).toContainText(tuner?.FriendlyName ?? '')
    await expect(row).toContainText('M3U playlist')
    await expect(row).toContainText('Online')
    await expect(row.locator('[data-admin-livetv-channels]')).toHaveText(/\d+ channels?/)
    const provider = root.locator(`[data-admin-livetv-provider="${config.ListingProviders?.[0]?.Id}"]`)
    await expect(provider).toContainText('XMLTV')
    await expect(provider.locator('[data-admin-livetv-mapped]')).toHaveText(/All tuners · \d+ mapped/)
    await expect(root.locator('[data-admin-figure="guide-days"]')).toContainText(config.GuideDays ? `${config.GuideDays} days` : 'Auto')
    // nothing about recordings or timers on this page
    await expect(root.getByText('Recordings and timers are managed by people in the app, not here.')).toBeVisible()
  })

  test('recording settings: guide days and start early saved for real, then restored', { tag: [TAG.admin] }, async ({ app, adminApi, page }) => {
    const before = (await adminApi.snapshotConfig('livetv')) as LiveTvConfig
    await app.goto('/admin/livetv')
    const root = app.pageRoot
    const days = before.GuideDays === 7 ? '6' : '7'
    await root.getByRole('combobox', { name: 'Days of guide data to download' }).click()
    await page.getByRole('listbox').getByRole('option', { name: days, exact: true }).click()
    await root.locator('[data-admin-field="PrePaddingSeconds"] input').fill('2')
    const bar = root.locator('[data-admin-save-bar]')
    await expect(bar).toContainText('2 changes are not saved yet')
    await expect(bar).toContainText('days of guide data')
    await bar.locator('[data-admin-save]').click()
    await expect(bar).toHaveCount(0)
    const after = await adminApi.request<LiveTvConfig>('GET', '/System/Configuration/livetv')
    expect(after.GuideDays).toBe(Number(days))
    expect(after.PrePaddingSeconds).toBe(120)
    // the tuners and providers were not touched by the save
    expect(after.TunerHosts).toEqual(before.TunerHosts)
    expect(after.ListingProviders).toEqual(before.ListingProviders)
    await expect(root.locator('[data-admin-figure="guide-days"]')).toContainText(`${days} days`)
  })

  test('a playlist that points at nothing is refused by the server; nothing is kept', { tag: [TAG.admin] }, async ({ app, adminApi, page, guard }) => {
    guard.allow(/http (404|500) POST .*\/LiveTv\/TunerHosts/, 'the server refuses a playlist it cannot open')
    const before = await adminApi.request<LiveTvConfig>('GET', '/System/Configuration/livetv')
    const name = adminApi.name('tuner')
    // whatever happens, no tuner of this test stays
    adminApi.track(`tuner ${name}`, async () => {
      const now = await adminApi.request<LiveTvConfig>('GET', '/System/Configuration/livetv')
      for (const x of now.TunerHosts ?? []) if (x.FriendlyName === name) await adminApi.request('DELETE', '/LiveTv/TunerHosts', { query: { id: x.Id } })
    })
    await app.goto('/admin/livetv')
    await app.pageRoot.locator('[data-admin-livetv-add-tuner]').first().click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('combobox', { name: 'Tuner type' }).click()
    await page.getByRole('listbox').getByRole('option', { name: 'M3U playlist' }).click()
    await dialog.locator('input[name="tuner-name"]').fill(name)
    await dialog.locator('input[name="tuner-url"]').fill('/nonexistent/wholphin-e2e.m3u')
    await dialog.locator('[data-admin-livetv-tuner-save]').click()
    await expect(dialog.locator('[data-admin-field-error]')).toHaveText('The server could not open this address or file.')
    await expect(dialog.locator('[data-admin-livetv-tuner-save]')).toHaveAttribute('aria-disabled', 'true')
    const after = await adminApi.request<LiveTvConfig>('GET', '/System/Configuration/livetv')
    expect(after.TunerHosts?.length).toBe(before.TunerHosts?.length)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
  })

  test('an HDHomeRun found on the network is added with its address and id', { tag: [TAG.admin] }, async ({ app, page }) => {
    const calls = await answerWrites(page)
    await page.route(/\/LiveTv\/Tuners\/Discover/, (route) =>
      json(route, [
        { Type: 'hdhomerun', Url: 'http://192.0.2.31', FriendlyName: 'HDHomeRun FLEX 4K', DeviceId: 'E2E00001', TunerCount: 4 },
        { Type: 'hdhomerun', Url: 'http://192.0.2.32', FriendlyName: 'HDHomeRun CONNECT', DeviceId: 'E2E00002', TunerCount: 2 },
      ]),
    )
    await app.goto('/admin/livetv')
    await app.pageRoot.locator('[data-admin-livetv-add-tuner]').first().click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('[data-admin-livetv-found]')).toContainText('192.0.2.31 · 4 tuners')
    await dialog.locator('[data-admin-livetv-device="E2E00002"]').check({ force: true })
    await dialog.locator('input[name="tuner-name"]').fill('Living room')
    await dialog.locator('[data-admin-livetv-tuner-save]').click()
    await expect(dialog).toHaveCount(0)
    const post = calls.find((c) => c.method === 'POST' && c.path.endsWith('/LiveTv/TunerHosts'))
    expect(post?.body).toMatchObject({ Type: 'hdhomerun', Url: 'http://192.0.2.32', DeviceId: 'E2E00002', FriendlyName: 'Living room', AllowHWTranscoding: true })
  })

  test('removing a tuner asks first and names it', { tag: [TAG.admin] }, async ({ app, adminApi, page }) => {
    const config = await adminApi.request<LiveTvConfig>('GET', '/System/Configuration/livetv')
    const tuner = config.TunerHosts?.[0]
    const calls = await answerWrites(page)
    await app.goto('/admin/livetv')
    await app.pageRoot.locator(`[data-admin-livetv-tuner="${tuner?.Id}"] [data-admin-livetv-action="remove"]`).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(`Remove ${tuner?.FriendlyName}?`)
    await expect(dialog).toContainText('Recordings already made stay.')
    // a danger dialog starts on Cancel
    await expect(dialog.locator('[data-admin-confirm-cancel]')).toBeFocused()
    await dialog.locator('[data-admin-confirm-ok]').click()
    await expect(dialog).toHaveCount(0)
    const del = calls.find((c) => c.method === 'DELETE')
    expect(del?.path).toMatch(/\/LiveTv\/TunerHosts$/)
    expect(del?.query.get('id')).toBe(tuner?.Id)
  })

  test('mapping a channel by hand writes the provider mapping list and refreshes the guide', { tag: [TAG.admin] }, async ({ app, adminApi, page }) => {
    const config = await adminApi.request<LiveTvConfig>('GET', '/System/Configuration/livetv')
    const provider = config.ListingProviders?.[0]
    const options = await adminApi.request<{ TunerChannels: { Id: string; Name: string; ProviderChannelId?: string }[]; ProviderChannels: { Id: string; Name: string }[] }>('GET', '/LiveTv/ChannelMappingOptions', { query: { providerId: provider?.Id } })
    const first = options.TunerChannels[0]
    const other = options.ProviderChannels.find((p) => p.Id !== first.ProviderChannelId)
    expect(other, 'the fixture guide has at least two channels').toBeTruthy()
    const calls = await answerWrites(page)
    await app.goto('/admin/livetv')
    await app.pageRoot.locator(`[data-admin-livetv-provider="${provider?.Id}"] [data-admin-livetv-action="map"]`).click()
    const dialog = page.getByRole('dialog')
    const total = options.TunerChannels.length
    const byName = options.TunerChannels.filter((c) => c.ProviderChannelId).length
    await expect(dialog.locator('[data-admin-livetv-matched]')).toHaveText(`Matched by name: ${byName} of ${total}`)
    await expect(dialog.locator('[data-admin-livetv-mapping-save]')).toHaveAttribute('aria-disabled', 'true')
    const name = first.Name.replace(/^\d+(?:[.-]\d+)?\s+/, '')
    await dialog.getByRole('combobox', { name: `Guide channel for ${name}` }).click()
    await page.getByRole('listbox').getByRole('option', { name: other?.Name, exact: true }).click()
    await expect(dialog.locator('[data-admin-livetv-matched]')).toHaveText(`Matched by name: ${byName - (first.ProviderChannelId ? 1 : 0)} of ${total}`)
    // search narrows the list
    await dialog.locator('input[name="search"]').fill(name)
    await expect(dialog.locator('[data-admin-livetv-channel]')).toHaveCount(options.TunerChannels.filter((c) => c.Name.toLowerCase().includes(name.toLowerCase())).length)
    await dialog.locator('[data-admin-livetv-mapping-save]').click()
    await expect(dialog).toHaveCount(0)
    const written = calls.find((c) => c.method === 'POST' && c.path.endsWith('/System/Configuration/livetv'))?.body as LiveTvConfig | undefined
    const saved = written?.ListingProviders?.find((p) => p.Id === provider?.Id)
    expect(saved?.ChannelMappings).toEqual([{ Name: first.Id, Value: other?.Id }])
    // the tuners went back unchanged
    expect(written?.TunerHosts).toEqual(config.TunerHosts)
    expect(calls.some((c) => c.method === 'POST' && c.path.includes('/ScheduledTasks/Running/'))).toBe(true)
  })

  test('an XMLTV guide is added with its categories; Refresh guide data starts the task', { tag: [TAG.admin] }, async ({ app, page }) => {
    const calls = await answerWrites(page)
    await app.goto('/admin/livetv')
    await app.pageRoot.locator('[data-admin-livetv-refresh]').click()
    await expect(page.locator('[data-admin-notice]').or(page.getByText('The guide is being refreshed.')).first()).toBeVisible()
    await app.pageRoot.locator('[data-admin-livetv-add-provider]').first().click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('input[name="xmltv-path"]').fill('https://epg.example.invalid/wholphin-e2e.xml')
    await dialog.locator('input[name="cat-movies"]').fill('movie | film')
    await dialog.locator('[data-admin-livetv-provider-save]').click()
    await expect(dialog).toHaveCount(0)
    const post = calls.find((c) => c.method === 'POST' && c.path.endsWith('/LiveTv/ListingProviders'))
    expect(post?.query.get('validateListings')).toBe('true')
    expect(post?.body).toMatchObject({ Type: 'xmltv', Path: 'https://epg.example.invalid/wholphin-e2e.xml', MovieCategories: ['movie', 'film'], EnableAllTuners: true })
    expect(calls.some((c) => c.path.includes('/ScheduledTasks/Running/'))).toBe(true)
  })

  test('Schedules Direct: sign in, choose a lineup; leaving after the sign-in takes the half-made provider away', { tag: [TAG.admin] }, async ({ app, page }) => {
    const calls = await answerWrites(page)
    await page.route(/\/LiveTv\/ListingProviders\/SchedulesDirect\/Countries/, (route) => json(route, { Europe: [{ fullName: 'United Kingdom', shortName: 'GBR', postalCodeExample: 'SW1A 1AA' }], ZZZ: [{ fullName: 'Hidden', shortName: 'ZZZ' }] }))
    await page.route(/\/LiveTv\/ListingProviders\/Lineups/, (route) => json(route, [{ Name: 'Freeview · London', Id: 'GBR-E2E-DEFAULT' }]))
    await app.goto('/admin/livetv')
    const open = async () => {
      await app.pageRoot.locator('[data-admin-livetv-add-provider]').first().click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('combobox', { name: 'Provider' }).click()
      await page.getByRole('listbox').getByRole('option', { name: 'Schedules Direct' }).click()
      await dialog.locator('input[name="sd-user"]').fill('wholphin-e2e')
      await dialog.locator('input[name="sd-password"]').fill('not-a-password')
      await dialog.locator('[data-admin-livetv-sign-in]').click()
      await expect(dialog.locator('[data-admin-livetv-signed-in]')).toBeVisible()
      return dialog
    }
    let dialog = await open()
    const signIn = calls.find((c) => c.method === 'POST' && c.query.get('validateLogin') === 'true')
    expect(signIn?.body).toMatchObject({ Type: 'SchedulesDirect', Username: 'wholphin-e2e', Password: 'not-a-password' })
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect.poll(() => calls.find((c) => c.method === 'DELETE')?.query.get('id')).toBe('wholphin-e2e-new')

    dialog = await open()
    await dialog.getByRole('combobox', { name: 'Country' }).click()
    await expect(page.getByRole('listbox').getByRole('option')).toHaveText(['Choose a country', 'United Kingdom'])
    await page.getByRole('listbox').getByRole('option', { name: 'United Kingdom' }).click()
    await dialog.locator('input[name="sd-postcode"]').fill('SW1A 1AA')
    await dialog.getByRole('combobox', { name: 'Lineup' }).click()
    await page.getByRole('listbox').getByRole('option', { name: 'Freeview · London' }).click()
    await dialog.locator('[data-admin-livetv-provider-save]').click()
    await expect(dialog).toHaveCount(0)
    const add = calls.findLast((c) => c.method === 'POST' && c.query.get('validateListings') === 'true')
    expect(add?.body).toMatchObject({ Id: 'wholphin-e2e-new', Type: 'SchedulesDirect', Country: 'GBR', ZipCode: 'SW1A 1AA', ListingsId: 'GBR-E2E-DEFAULT' })
    // the added provider was not taken away
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1)
  })

  test('not set up: what to do first, and a guide waits for a tuner', { tag: [TAG.admin] }, async ({ app, page }) => {
    await page.route(/\/System\/Configuration\/livetv$/, (route) => (route.request().method() === 'GET' ? json(route, { TunerHosts: [], ListingProviders: [], PrePaddingSeconds: 0, PostPaddingSeconds: 0 }) : route.abort()))
    await app.goto('/admin/livetv')
    const root = app.pageRoot
    await expect(root.locator('[data-admin-livetv-not-set-up]')).toContainText('Live TV is not set up.')
    await expect(root.locator('[data-admin-livetv-add-provider]')).toHaveAttribute('aria-disabled', 'true')
    await expect(root.getByText('Add a tuner first.')).toBeVisible()
    await expect(root.locator('[data-admin-livetv-refresh]')).toHaveCount(0)
    await root.locator('[data-admin-livetv-add-tuner]').click()
    await expect(page.getByRole('dialog')).toContainText('Add a tuner')
  })
})
