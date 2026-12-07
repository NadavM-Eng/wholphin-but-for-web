// Frame recordings of the admin panel at normal speed (animations on): a quick mouse sweep across the charts and quick ticking in the people filter, saved as numbered JPEG frames (CDP screencast) to judge flicker; compare-only, run on request.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'
import type { Scene } from '../types.ts'
import { activityQuiet } from './admin-devices.ts'
import { fillQuiet } from './admin-overview.ts'

// TESTSRV_INSTANCE=admin npx tsx tools/shots/cli.ts --as admin --scene 'admin-motion*' --theme PURPLE --viewport admin-1536x864 --channel msedge
// MOTION_OUT=<folder under shots/out> picks where the frames go (default shots/out/motion).

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Records the page while `act` runs: every compositor frame as a JPEG with its time, into shots/out/<MOTION_OUT>/<label>/. */
async function record(page: Page, label: string, act: () => Promise<void>) {
  const dir = path.join('shots', 'out', process.env.MOTION_OUT ?? 'motion', label)
  mkdirSync(dir, { recursive: true })
  const cdp = await page.context().newCDPSession(page)
  const times: number[] = []
  let n = 0
  cdp.on('Page.screencastFrame', (f: { data: string; sessionId: number; metadata: { timestamp?: number } }) => {
    writeFileSync(path.join(dir, `frame-${String(n).padStart(3, '0')}.jpg`), Buffer.from(f.data, 'base64'))
    times.push(f.metadata.timestamp ?? 0)
    n++
    void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, everyNthFrame: 1 })
  await wait(150)
  await act()
  await wait(400)
  await cdp.send('Page.stopScreencast')
  await cdp.detach()
  writeFileSync(path.join(dir, 'times.json'), JSON.stringify(times))
}

/** Moves the mouse from (x0, y) to (x1, y) in `steps` moves, `every` ms apart: a quick hand, not a teleport. */
async function sweep(page: Page, x0: number, x1: number, y: number, steps: number, every: number) {
  for (let i = 0; i <= steps; i++) {
    await page.mouse.move(x0 + ((x1 - x0) * i) / steps, y)
    await wait(every)
  }
}

async function charts(page: Page) {
  await fillQuiet(page)
  const hours = await page.locator('[data-admin-chart="hours"]').boundingBox()
  const days = await page.locator('[data-admin-chart="per-day"]').boundingBox()
  if (!hours || !days) throw new Error('charts not found')
  // the evening row of the hour grid: the busiest dots, right half
  const y = hours.y + hours.height * 0.62
  await page.mouse.move(hours.x + hours.width * 0.55, y)
  await wait(400)
  await record(page, 'hours', () => sweep(page, hours.x + hours.width * 0.55, hours.x + hours.width * 0.98, y, 30, 12))
  await page.mouse.move(days.x + days.width * 0.15, days.y + days.height * 0.5)
  await wait(400)
  await record(page, 'per-day', () => sweep(page, days.x + days.width * 0.15, days.x + days.width * 0.95, days.y + days.height * 0.5, 40, 12))
}

async function people(page: Page) {
  await activityQuiet(page)
  await page.locator('[data-admin-people="person"]').click()
  const boxes = page.locator('[data-admin-people-list] [data-admin-person-toggle]')
  await boxes.first().waitFor()
  await record(page, 'people', async () => {
    for (let i = 0; i < 6; i++) {
      await boxes.nth(i).click()
      await wait(45)
    }
    for (let i = 0; i < 6; i++) {
      await boxes.nth(i).click()
      await wait(45)
    }
  })
}

/**
 * The Overview's Now playing panel with two or more live sessions (another process makes them): 60 s of frames and,
 * every 250 ms, the order of the rows, written to order.json; counts how often the order changed.
 */
async function nowPlaying(page: Page) {
  await page.locator('[data-admin-session]').nth(1).waitFor({ timeout: 30_000 })
  const dir = path.join('shots', 'out', process.env.MOTION_OUT ?? 'motion', 'now-playing')
  mkdirSync(dir, { recursive: true })
  const orders: string[][] = []
  await record(page, 'now-playing', async () => {
    const end = Date.now() + Number(process.env.MOTION_SECONDS ?? 60) * 1000
    while (Date.now() < end) {
      orders.push((await page.evaluate("[...document.querySelectorAll('[data-admin-session]')].map((e) => e.getAttribute('data-admin-session'))")) as string[])
      await wait(250)
    }
  })
  let flips = 0
  for (let i = 1; i < orders.length; i++) if (orders[i]!.join() !== orders[i - 1]!.join()) flips++
  writeFileSync(path.join(dir, 'order.json'), JSON.stringify({ samples: orders.length, flips, orders }))
  console.log(`[motion] now playing: ${orders.length} samples, the order changed ${flips} times`)
}

const scene = (name: string, p: string, prepare: (page: Page) => Promise<void>): Scene => ({
  name,
  group: 'admin',
  path: p,
  adminOnly: true,
  servers: ['test'],
  waitFor: 'h1',
  prepare,
  animations: true,
  compareOnly: true,
})

export const adminMotionScenes: Scene[] = [
  scene('admin-motion-charts', '/admin', charts),
  scene('admin-motion-people', '/admin/activity', people),
  // live sessions are filtered by their last activity: the page's clock must be the real one, not the run's 20:00
  { ...scene('admin-motion-nowplaying', '/admin', nowPlaying), clock: () => new Date().toISOString() },
]
