// The release calendar's scenes: the Jellyfin Enhanced plugin and Seerr are answered from invented fixtures (no request ever reaches a server), one scene per C3 board state.
import type { Page, Route } from '@playwright/test'
import { calendarMonthFixture, FIXTURE_REQUESTED } from '../../../src/features/calendar/fixtures.ts'
import type { Scene } from '../types.ts'

type Mode = 'ok' | 'missing' | 'empty' | 'error' | 'source-failed' | 'loading'

const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

const CONFIG = { CalendarPageEnabled: true, CalendarTimeFormat: '5pm/5:30pm', JellyseerrEnabled: true, ShokoConfigured: false }

interface Setup {
  mode?: Mode
  /** Seerr linked (requests known, Request offered); otherwise "My requests" is disabled. */
  seerr?: boolean
  /** Per-user calendar preferences written before the reload. */
  prefs?: Record<string, unknown>
  /** The plugin's first day of the week (the phone boards use Monday from the server; desktop Hebrew uses the locale). */
  firstDay?: string | null
}

/** Answers the plugin and Seerr, writes the person's preferences, then reloads so the page and the drawer see them. */
async function setUp(page: Page, s: Setup) {
  const mode = s.mode ?? 'ok'
  const now = await page.evaluate(() => Date.now())
  const d = new Date(now)
  const base = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  await page.route(/\/JellyfinEnhanced\/public-config/, (r) =>
    mode === 'missing' ? r.fulfill({ status: 404, body: '' }) : json(r, { ...CONFIG, CalendarFirstDayOfWeek: s.firstDay === undefined ? 'Monday' : s.firstDay }),
  )
  await page.route(/\/JellyfinEnhanced\/arr\/calendar/, async (r) => {
    if (mode === 'loading') return // never answered: the loading state stays
    if (mode === 'error') return json(r, { message: 'invented failure' }, 500)
    if (mode === 'empty') return json(r, { events: [], errors: [] })
    const data = calendarMonthFixture(base)
    return json(r, mode === 'source-failed' ? { ...data, errors: [{ instanceName: 'x', source: 'x', reason: 'timeout' }] } : data)
  })
  await page.route(/\/JellyfinEnhanced\/items\/by-providers/, (r) => json(r, 'No provider ids supplied or no items found', 400))
  // Seerr: answered here, never reached (no request leaves the browser)
  await page.route('**/seerr-proxy/api/v1/**', (r) => {
    const url = r.request().url()
    const method = r.request().method()
    if (/\/settings\/public/.test(url)) return json(r, { initialized: true, applicationTitle: 'Seerr', movie4kEnabled: false, series4kEnabled: false })
    if (/\/auth\/me/.test(url)) return s.seerr ? json(r, { id: 42, permissions: 32, displayName: 'test' }) : json(r, { message: 'no' }, 403)
    if (/\/request(\?|$)/.test(url) && method === 'GET')
      return json(r, {
        pageInfo: { page: 1, pages: 1, results: FIXTURE_REQUESTED.length },
        results: FIXTURE_REQUESTED.map((k, i) => ({ id: 500 + i, status: 1, type: k.split(':')[0], media: { tmdbId: Number(k.split(':')[1]) } })),
      })
    if (/\/request$/.test(url) && method === 'POST') return json(r, { id: 999999, status: 1 }, 201)
    if (/\/request\/\d+$/.test(url) && method === 'DELETE') return json(r, {})
    // a show's Request opens Request content's seasons dialog, which reads the show's seasons
    const tv = /\/tv\/(\d+)$/.exec(url)
    if (tv) return json(r, { id: Number(tv[1]), name: 'Copper Valley', firstAirDate: '2026-01-10', seasons: [1, 2, 3].map((n) => ({ seasonNumber: n, episodeCount: 8 })) })
    return json(r, {})
  })
  await page.evaluate(
    ({ seerr, prefs }) => {
      const raw = JSON.parse(localStorage.getItem('wholphin.session.v1') ?? '{}') as {
        state?: { mostRecent?: { serverId?: string | null; userId?: string | null } }
      }
      const cur = raw.state?.mostRecent
      if (!cur?.serverId || !cur.userId) return
      // no local helper functions in here: tsx would wrap them in __name(), which does not exist in the page
      const key = `${cur.serverId.replace(/-/g, '').toLowerCase()}:${cur.userId.replace(/-/g, '').toLowerCase()}`
      const links = JSON.parse(localStorage.getItem('wholphin.seerr.links.v1') ?? '{}') as Record<string, unknown>
      if (seerr) links[key] = { method: 'jellyfin', username: 'test', seerrUserId: 42, linkedAt: Date.now() }
      else delete links[key]
      localStorage.setItem('wholphin.seerr.links.v1', JSON.stringify(links))
      const prefKey = `wholphin.prefs.user.v1.${key}`
      const current = JSON.parse(localStorage.getItem(prefKey) ?? '{}') as Record<string, unknown>
      for (const k of Object.keys(current)) if (k.startsWith('webCalendar')) delete current[k]
      localStorage.setItem(prefKey, JSON.stringify({ ...current, ...prefs }))
    },
    { seerr: !!s.seerr, prefs: s.prefs ?? {} },
  )
  await page.reload()
  await page.locator('[data-calendar-state], [data-calendar-days]').first().waitFor({ timeout: 15000 })
  if (mode === 'loading') await page.waitForTimeout(400)
}

const entry = (page: Page, title: string) => page.locator('[data-calendar-entry]').filter({ hasText: title }).first()

type Then = (page: Page) => Promise<void>

const scene = (name: string, path: string, s: Setup = {}, then?: Then, extra: Partial<Scene> = {}): Scene => ({
  name,
  group: 'calendar',
  path,
  prepare: async (page) => {
    await setUp(page, s)
    if (then) await then(page)
  },
  fullPage: true,
  allow: [/JellyfinEnhanced/, /seerr-proxy/],
  ...extra,
})

const linked: Setup = { seerr: true }

/** Pop-ups close when the window resizes, and a full-page picture resizes it: these are taken at window size. */
const popup: Partial<Scene> = { fullPage: false }
const popupDesktop: Partial<Scene> = { fullPage: false, viewports: ['desktop', 'laptop', 'wide'] }

export const calendarScenes: Scene[] = [
  // C3-A-Month, C3-A-Agenda, C3-Week, C3-Day (desktop); C3-Phone-Month, C3-Phone-Agenda at phone width
  scene('calendar-month', '/calendar?view=month', linked),
  scene('calendar-agenda', '/calendar?view=agenda', linked),
  scene('calendar-week', '/calendar?view=week', linked),
  scene('calendar-day', '/calendar?view=day', linked),
  // the Hebrew desktop month starts on the locale's own day (Sunday) when the server sends no setting
  scene('calendar-month-locale-week', '/calendar?view=month', { ...linked, firstDay: null }),
  // C3-Popups / C3-Rtl-Popups
  scene('calendar-bubble', '/calendar?view=month', linked, async (page) => {
    await entry(page, 'The Long Meridian').hover()
    await page.locator('[data-calendar-bubble]').waitFor()
  }, popupDesktop),
  scene('calendar-more', '/calendar?view=month', linked, async (page) => {
    await page.locator('[data-calendar-more]').first().click()
    await page.locator('[data-calendar-popup="day-list"]').waitFor()
  }, popupDesktop),
  scene('calendar-view-menu', '/calendar?view=month', linked, async (page) => {
    await page.locator('[data-calendar-view-button]').click()
    await page.locator('[data-calendar-popup="view"]').waitFor()
  }, popup),
  scene('calendar-menu', '/calendar?view=agenda', linked, async (page) => {
    await entry(page, 'Saltwater Kings').click({ button: 'right' })
    await page.locator('[data-calendar-popup="menu"]').waitFor()
  }, popupDesktop),
  scene('calendar-filters', '/calendar?view=month', { prefs: { webCalendarFilters: ['digital', 'episode'] } }, async (page) => {
    await page.locator('[data-calendar-filter-button]').click()
    await page.locator('[data-calendar-filters]').waitFor()
  }, popup),
  scene('calendar-details-episode', '/calendar?view=agenda', linked, async (page) => {
    await entry(page, 'Saltwater Kings').click()
    await page.locator('[data-calendar-details]').waitFor()
  }, popup),
  scene('calendar-details-film', '/calendar?view=agenda', linked, async (page) => {
    await entry(page, 'The Winter Ledger').click()
    await page.locator('[data-calendar-details]').waitFor()
  }, popup),
  scene('calendar-details-hebrew', '/calendar?view=agenda', linked, async (page) => {
    await entry(page, 'עונת המלח').click()
    await page.locator('[data-calendar-details]').waitFor()
  }, popup),
  scene('calendar-request-notice', '/calendar?view=agenda', linked, async (page) => {
    await entry(page, 'The Winter Ledger').click()
    await page.locator('[data-calendar-action="request"]').click()
    await page.locator('[data-calendar-notice]').waitFor()
  }, popup),
  // a show's Request: Request content's seasons dialog, the episode's season ticked
  scene('calendar-request-seasons', '/calendar?view=agenda', linked, async (page) => {
    await entry(page, 'Copper Valley').click()
    await page.locator('[data-calendar-action="request"]').click()
    await page.locator('[data-request-seasons]').waitFor()
  }, popup),
  scene('calendar-group-open', '/calendar?view=month', linked, async (page) => {
    await entry(page, 'Harbor Lights').click()
  }, popupDesktop),
  // C3-States
  scene('calendar-loading', '/calendar?view=month', { mode: 'loading' }, undefined, { allowEmpty: true }),
  scene('calendar-empty', '/calendar?view=month', { mode: 'empty' }, undefined, { allowEmpty: true }),
  scene('calendar-nomatch', '/calendar?view=month', { prefs: { webCalendarFilters: ['physical', 'available', 'cinema'], webCalendarFilterMode: 'all' } }, undefined, { allowEmpty: true }),
  scene('calendar-error', '/calendar?view=month', { mode: 'error' }, undefined, { allowEmpty: true }),
  scene('calendar-source-failed', '/calendar?view=month', { ...linked, mode: 'source-failed' }),
  scene('calendar-missing', '/calendar?view=month', { mode: 'missing' }, undefined, { allowEmpty: true }),
]
