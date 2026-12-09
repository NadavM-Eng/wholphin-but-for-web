// Measures live updates on the test server: socket cost at rest, a change from another device, return to a hidden tab, and a library scan; checks that focus and scroll stay put.
//
//   node tools/perf/live.mjs <label> [--scan]      (the app on PERF_APP_URL, default the side instance on 8093)
//
// Output: shots/out/perf/live-<label>.json. One headless muted Edge. Every change it makes on the test server is undone,
// and its three sign-ins are signed out at the end.
import { APP, jf, launchEdge, save, signedInContext, signIn, sleep } from './lib.mjs'

const label = process.argv[2] ?? 'run'
const withScan = process.argv.includes('--scan')
const IDLE_MS = 60_000
const HIDDEN_MS = 40_000

const me = await signIn('live')
const other = await signIn('live-other')
const admin = await signIn('admin')
const uid = me.user.Id

const browser = await launchEdge()
const out = { label, app: APP, phases: {} }
try {
  const ctx = await signedInContext(browser, me)
  // the tab's visibility is driven by the script (headless pages are always "visible")
  await ctx.addInitScript(() => {
    const vis = () => window.__perfVis ?? 'visible'
    Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: vis })
    Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => vis() === 'hidden' })
  })
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Performance.enable')

  // ---- recorders ----
  const http = []
  const reqs = new Map()
  cdp.on('Network.requestWillBeSent', (e) => reqs.set(e.requestId, { url: e.request.url, type: e.type, method: e.request.method, wall: Date.now() }))
  cdp.on('Network.loadingFinished', (e) => {
    const r = reqs.get(e.requestId)
    if (r && r.type !== 'WebSocket') http.push({ ...r, bytes: e.encodedDataLength, end: Date.now() })
  })
  const frames = []
  cdp.on('Network.webSocketFrameReceived', (e) => {
    let type = '?'
    try {
      type = JSON.parse(e.response.payloadData).MessageType
    } catch {}
    frames.push({ dir: 'in', type, bytes: e.response.payloadData.length, wall: Date.now() })
  })
  cdp.on('Network.webSocketFrameSent', (e) => {
    let type = '?'
    try {
      type = JSON.parse(e.response.payloadData).MessageType
    } catch {}
    frames.push({ dir: 'out', type, bytes: e.response.payloadData.length, wall: Date.now() })
  })
  let sockets = 0
  cdp.on('Network.webSocketCreated', () => sockets++)
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))

  async function phase(name, fn) {
    const t0 = Date.now()
    const h0 = http.length
    const f0 = frames.length
    const m0 = await metrics()
    const extra = (await fn()) ?? {}
    const m1 = await metrics()
    const hs = http.slice(h0)
    const fs = frames.slice(f0)
    const byType = {}
    for (const f of fs) byType[`${f.dir}:${f.type}`] = (byType[`${f.dir}:${f.type}`] ?? 0) + 1
    const api = hs.filter((r) => r.type !== 'Image')
    out.phases[name] = {
      seconds: (Date.now() - t0) / 1000,
      apiRequests: api.length,
      apiKB: Math.round(api.reduce((s, r) => s + r.bytes, 0) / 102.4) / 10,
      images: hs.length - api.length,
      imageKB: Math.round(hs.filter((r) => r.type === 'Image').reduce((s, r) => s + r.bytes, 0) / 102.4) / 10,
      wsFramesIn: fs.filter((f) => f.dir === 'in').length,
      wsFramesOut: fs.filter((f) => f.dir === 'out').length,
      wsBytes: fs.reduce((s, f) => s + f.bytes, 0),
      wsTypes: byType,
      mainThreadMs: Math.round((m1.TaskDuration - m0.TaskDuration) * 1000),
      scriptMs: Math.round((m1.ScriptDuration - m0.ScriptDuration) * 1000),
      paths: [...new Set(api.map((r) => `${r.method} ${new URL(r.url).pathname.replace(/[0-9a-f]{32}/g, ':id')}`))],
      ...extra,
    }
    console.log(name, JSON.stringify(out.phases[name]))
  }

  /** Waits until no API request has finished for `quietMs` (or `maxMs`); returns the last finish time. */
  async function quiet(since, quietMs = 2500, maxMs = 20_000) {
    const start = Date.now()
    for (;;) {
      const last = Math.max(since, ...http.filter((r) => r.end >= since && r.type !== 'Image').map((r) => r.end))
      if (Date.now() - last >= quietMs || Date.now() - start > maxMs) return last
      await sleep(200)
    }
  }

  /** Marks the focused card and the scroll offsets, and counts cards removed from the page, to check updates in place. */
  const look = {
    mark: async () => {
      // the app scrolls a focused row into view: let that settle before taking the offsets
      await page.evaluate(() => {
        const rows = [...document.querySelectorAll('[data-home-rows] > div')]
        rows.at(-1)?.querySelector('a, button, [tabindex]')?.focus({ preventScroll: true })
      })
      await sleep(1500)
      return page.evaluate(() => {
        const rows = [...document.querySelectorAll('[data-home-rows] > div')]
        const card = rows.at(-1)?.querySelector('a, button, [tabindex]')
        card?.focus({ preventScroll: true })
        card?.setAttribute('data-perf-mark', '')
        const list = document.querySelector('[data-home-rows]')
        window.__perfRemoved = 0
        window.__perfObs?.disconnect()
        window.__perfObs = new MutationObserver((ms) => {
          for (const m of ms) for (const n of m.removedNodes) if (n.nodeType === 1 && (n.matches('img') || n.querySelector?.('img'))) window.__perfRemoved++
        })
        window.__perfObs.observe(document.body, { childList: true, subtree: true })
        return { focused: !!card, scrollTop: list?.scrollTop ?? 0, windowY: scrollY, cards: document.querySelectorAll('[data-home-rows] img').length }
      })
    },
    check: () =>
      page.evaluate(() => {
        const list = document.querySelector('[data-home-rows]')
        return {
          focusKept: !!document.activeElement?.hasAttribute('data-perf-mark'),
          scrollTop: list?.scrollTop ?? 0,
          windowY: scrollY,
          cards: document.querySelectorAll('[data-home-rows] img').length,
          imagesRemoved: window.__perfRemoved,
        }
      }),
  }
  // the spinner Home shows while it refreshes: sampled during an update
  const watchSpinner = () =>
    page.evaluate(() => {
      window.__perfSpinner = false
      const t = setInterval(() => {
        // Home's refresh spinner is the element right after the rows (cards carry their own progress bars)
        const sib = document.querySelector('[data-home-rows]')?.nextElementSibling
        if (sib && sib.querySelector('svg, [role="progressbar"]')) window.__perfSpinner = true
      }, 50)
      window.__perfSpinnerStop = () => (clearInterval(t), window.__perfSpinner)
    })

  // ---- load Home ----
  await page.goto(APP + '/', { waitUntil: 'load' })
  await page.waitForSelector('[data-home-rows] img', { timeout: 30_000 })
  await quiet(Date.now(), 3000, 30_000)
  out.socketsOpened = sockets

  await phase('idle-60s', () => sleep(IDLE_MS))

  // an unwatched movie from "Recently added" (a Home row hides watched ones)
  const latest = await jf(me, `/Items/Latest?userId=${uid}&includeItemTypes=Movie&limit=5&isPlayed=false`)
  const target = latest.find((i) => !i.UserData?.Played) ?? latest[0]
  const sessionBody = { ItemId: target.Id, PlayMethod: 'DirectPlay', CanSeek: true, PositionTicks: 0 }

  await page.evaluate(() => document.querySelector('[data-home-rows]')?.scrollTo({ top: 200 }))
  const before1 = await look.mark()
  await watchSpinner()
  await phase('other-device-watches-10-min', async () => {
    const t = Date.now()
    await jf(other, '/Sessions/Playing', { method: 'POST', body: JSON.stringify(sessionBody) })
    await jf(other, '/Sessions/Playing/Stopped', { method: 'POST', body: JSON.stringify({ ...sessionBody, PositionTicks: 600_000_000 * 10 }) })
    await sleep(500)
    const last = await quiet(t)
    const msg = frames.find((f) => f.wall >= t && f.type === 'UserDataChanged')
    return { messageAfterMs: msg ? msg.wall - t : null, refreshedAfterMs: last > t ? last - t : null, before: before1, after: await look.check(), spinner: await page.evaluate(() => window.__perfSpinnerStop()) }
  })

  const before2 = await look.mark()
  await watchSpinner()
  await phase('other-device-marks-watched', async () => {
    const t = Date.now()
    await jf(other, `/UserPlayedItems/${target.Id}?userId=${uid}`, { method: 'POST' })
    await sleep(500)
    const last = await quiet(t)
    const msg = frames.find((f) => f.wall >= t && f.type === 'UserDataChanged')
    return { messageAfterMs: msg ? msg.wall - t : null, refreshedAfterMs: last > t ? last - t : null, before: before2, after: await look.check(), spinner: await page.evaluate(() => window.__perfSpinnerStop()) }
  })
  // undo: unwatched again (this also clears the resume point)
  await phase('other-device-unmarks', async () => {
    const t = Date.now()
    await jf(other, `/UserPlayedItems/${target.Id}?userId=${uid}`, { method: 'DELETE' })
    await sleep(500)
    await quiet(t)
  })

  const before4 = await look.mark()
  await watchSpinner()
  await phase('other-device-favourites', async () => {
    const t = Date.now()
    await jf(other, `/UserFavoriteItems/${target.Id}?userId=${uid}`, { method: 'POST' })
    await sleep(500)
    const last = await quiet(t)
    const msg = frames.find((f) => f.wall >= t && f.type === 'UserDataChanged')
    return { messageAfterMs: msg ? msg.wall - t : null, refreshedAfterMs: last > t ? last - t : null, before: before4, after: await look.check(), spinner: await page.evaluate(() => window.__perfSpinnerStop()) }
  })
  await phase('other-device-unfavourites', async () => {
    const t = Date.now()
    await jf(other, `/UserFavoriteItems/${target.Id}?userId=${uid}`, { method: 'DELETE' })
    await sleep(500)
    await quiet(t)
  })

  await phase('hidden-40s', async () => {
    await page.evaluate(() => {
      window.__perfVis = 'hidden'
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('blur'))
    })
    await sleep(HIDDEN_MS)
  })
  await phase('return-to-tab', async () => {
    const t = Date.now()
    await page.evaluate(() => {
      window.__perfVis = 'visible'
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
    })
    await sleep(300)
    await quiet(t)
  })

  if (withScan) {
    const before3 = await look.mark()
    await phase('library-scan', async () => {
      const t = Date.now()
      await jf(admin, '/Library/Refresh', { method: 'POST' })
      let running = false
      let ran = 0
      for (;;) {
        await sleep(2000)
        const tasks = await jf(admin, '/ScheduledTasks?isHidden=false')
        const scan = tasks.find((x) => x.Key === 'RefreshLibrary')
        if (scan?.State === 'Running') running = true
        if ((running || Date.now() - t > 20_000) && scan?.State !== 'Running') break
        if (Date.now() - t > 6 * 60_000) break
        ran = Date.now() - t
      }
      // the last batch of changes and the app's quiet wait
      await sleep(25_000)
      await quiet(Date.now() - 25_000)
      return { scanSeconds: Math.round((Date.now() - t) / 1000), before: before3, after: await look.check(), sawRunning: running, ran }
    })
  }
  out.totalSocketsOpened = sockets
} finally {
  await browser.close()
  for (const s of [me, other, admin]) await jf(s, '/Sessions/Logout', { method: 'POST' }).catch(() => {})
}
console.log('saved', save(`live-${label}.json`, out))
